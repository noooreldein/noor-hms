/**
 * The two things a screenshot hides: a word broken across lines, and a line left holding one word alone.
 *
 * Kept in its own module so the capture set and the probe that proves it fires use one implementation.
 */
/**
 * Walk the rendered text and report the two things a picture hides.
 *
 * The owner's rule: a word may not be broken across lines, and a line may not be left holding one word on
 * its own. Both are measured from the rendered boxes, not from the source — a name that fits at 1440 can
 * still break at 390, and that is exactly how «د. كريم عبد / الله» got shipped.
 *
 *   word-split — one word whose boxes sit on more than one line.
 *   widow      — a leaf element of two or more words whose last line holds a single word.
 */
export async function layoutFaults(page) {
  return page.evaluate(() => {
    const out = [];
    const seen = new Set();
    const labelOf = (el) => {
      const cls = typeof el.className === 'string' && el.className.trim()
        ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.')
        : '';
      return (el.tagName.toLowerCase() + cls).slice(0, 60);
    };
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode;
      const text = node.nodeValue || '';
      if (!text.trim()) continue;
      const el = node.parentElement;
      if (!el || /^(script|style|noscript|title)$/i.test(el.tagName)) continue;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      const range = document.createRange();
      const words = [];
      const re = /\S+/g;
      let m;
      while ((m = re.exec(text))) {
        range.setStart(node, m.index);
        range.setEnd(node, m.index + m[0].length);
        const rects = Array.from(range.getClientRects()).filter(r => r.width > 0.5 && r.height > 0.5);
        if (!rects.length) continue;
        const tops = [...new Set(rects.map(r => Math.round(r.top)))].sort((a, b) => a - b);
        words.push({ w: m[0], tops });
      }
      if (!words.length) continue;

      for (const { w, tops } of words) {
        if (tops.length < 2) continue;
        const key = 'split|' + w + '|' + labelOf(el);
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({ kind: 'word-split', text: w, element: labelOf(el) });
      }

      const leaf = el.childElementCount === 0;
      if (!leaf || words.length < 2) continue;
      const box = el.getBoundingClientRect();
      if (box.width < 1 || box.height < 1) continue;
      const lines = [...new Set(words.flatMap(wd => wd.tops))].sort((a, b) => a - b);
      if (lines.length < 2) continue;
      const last = lines[lines.length - 1];
      const starting = words.filter(wd => wd.tops[0] === last);
      if (starting.length !== 1) continue;
      const key = 'widow|' + text.trim() + '|' + labelOf(el);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ kind: 'widow', text: starting[0].w, element: labelOf(el) });
    }
    return out.slice(0, 12);
  });
}

