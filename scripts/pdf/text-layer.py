"""
Give a PDF a text layer that says what the font says.

WeasyPrint writes ToUnicode entries for shaped glyphs, and for a mark glyph it writes the base letter
and the mark together — a damma comes out as «أ ُ» — so a page that draws «سُحبت» extracts as «سُأحبت».
The font's own cmap knows the truth: that glyph is U+064F. This rewrites each entry from the cmap.

Glyph-keyed and consistent: the map is built per font, every glyph id gets exactly one character, and a
glyph id that the font's cmap claims for two different characters is a loud failure rather than a guess.
Only the text layer changes; nothing in the content stream is touched.
"""
import io
import re
import sys
import unicodedata
import pikepdf
from fontTools.ttLib import TTFont


class ConflictingGlyph(Exception):
    pass


def cmap_by_gid(font_bytes: bytes) -> dict[int, str]:
    tt = TTFont(io.BytesIO(font_bytes))
    best = tt.getBestCmap() or {}
    by_gid: dict[int, set[str]] = {}
    for cp, gname in best.items():
        try:
            gid = tt.getGlyphID(gname)
        except Exception:
            continue
        by_gid.setdefault(gid, set()).add(chr(cp))
    out: dict[int, str] = {}
    # a presentation form and its base letter are one character for a reader: «ﺃ» and «أ» are the same
    # letter, and a lam-alef ligature decomposes to two letters, which is exactly what the text layer
    # should say. Normalise before deciding whether two claims really conflict.
    by_gid = {gid: {unicodedata.normalize('NFKC', c) for c in chars} for gid, chars in by_gid.items()}
    for gid, chars in by_gid.items():
        if len(chars) > 1:
            # a space and a no-break space sharing one glyph is a difference of width, not of character:
            # the text layer says a space either way. Anything else is a real ambiguity and must stop.
            if all(c.isspace() for c in chars):
                out[gid] = ' '
                continue
            raise ConflictingGlyph(f'glyph {gid} is claimed by {sorted(chars)}')
        out[gid] = next(iter(chars))
    return out


def build_cmap(entries: dict[int, str]) -> str:
    """A ToUnicode CMap that maps every glyph id to exactly one string."""
    lines = [
        '/CIDInit /ProcSet findresource begin',
        '12 dict begin',
        'begincmap',
        '/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def',
        '/CMapName /Adobe-Identity-UCS def',
        '/CMapType 2 def',
        '1 begincodespacerange',
        '<0000> <FFFF>',
        'endcodespacerange',
    ]
    items = sorted(entries.items())
    for i in range(0, len(items), 100):
        chunk = items[i:i + 100]
        lines.append(f'{len(chunk)} beginbfchar')
        for gid, text in chunk:
            hexed = ''.join(f'{ord(c):04X}' for c in text)
            lines.append(f'<{gid:04X}> <{hexed}>')
        lines.append('endbfchar')
    lines += ['endcmap', 'CMapName currentdict /CMap defineresource pop', 'end', 'end']
    return '\n'.join(lines)


def rewrite(src: str, dst: str) -> list[str]:
    pdf = pikepdf.open(src)
    report: list[str] = []
    for pageno, page in enumerate(pdf.pages, 1):
        fonts = page.Resources.get('/Font')
        if fonts is None:
            continue
        for key, font in fonts.items():
            desc = font.get('/DescendantFonts')
            fd = desc[0].get('/FontDescriptor') if desc is not None else font.get('/FontDescriptor')
            if fd is None or '/FontFile2' not in fd:
                continue
            by_gid = cmap_by_gid(fd['/FontFile2'].read_bytes())
            tu = font.get('/ToUnicode')
            existing: dict[int, str] = {}
            if tu is not None:
                data = tu.read_bytes().decode('latin-1')
                for gid, hexed in re.findall(r'<([0-9A-Fa-f]{4})>\s*<([0-9A-Fa-f]{4,8})>', data):
                    chars = ''.join(chr(int(hexed[i:i + 4], 16)) for i in range(0, len(hexed), 4))
                    existing[int(gid, 16)] = chars
            # the font's cmap is the authority; an entry the font does not explain is left as it was
            wanted = dict(existing)
            corrected = 0
            for gid, ch in by_gid.items():
                if wanted.get(gid) != ch:
                    wanted[gid] = ch
                    corrected += 1
            if not wanted:
                continue
            cmap = build_cmap(wanted)
            if tu is None:
                font['/ToUnicode'] = pdf.make_stream(cmap.encode('latin-1'))
            else:
                tu.write(cmap.encode('latin-1'))
            report.append(f'page {pageno} font {font.get("/BaseFont")}: {corrected} glyphs corrected, {len(wanted)} mapped')
    pdf.save(dst)
    return report


if __name__ == '__main__':
    for line in rewrite(sys.argv[1], sys.argv[2]):
        print(line)
