# The print text layer

A printed page can look right and still be broken. If the PDF stores Arabic in **visual** order, the
page renders correctly but the text layer is useless: searching the PDF finds nothing, copying gives
reversed strings, and a screen reader reads nonsense. Nothing on the page looks wrong, so this is only
found by extracting the text and matching a known string.

## What we found (17 December 2026)

Chrome's print-to-PDF (`page.pdf()` in puppeteer) writes Arabic in visual order. Reproduced on a
minimal page, one line, two fonts — so it is the print pipeline, not the font's ToUnicode map:

| Renderer | Extracted line | Verdict |
| --- | --- | --- |
| Chrome + Noto Naskh Arabic | `معمل النيل· إلكترون ًيا· الهيموجلوبين· الإفراج· أنثى` | word order reversed, `إلكترونيًا` split |
| Chrome + Arial | `النيل معمل · إلكترون ًيا · الهيموجلوبين · اإلفراج · أنثى` | reversed, lam-alef reordered |
| wkhtmltopdf | `ﻣﻌﻤﻞ اﻟﻨﻴﻞ…` | presentation forms plus reversal |
| LibreOffice (`soffice --convert-to pdf`) | (empty) | no text layer at all in this environment |
| WeasyPrint | `أنثى · الإفراج · الهيموجلوبين · إلكترونيًا · معمل النيل` | correct — every probe string found exactly |

Probe strings: `أنثى` · `الإفراج` · `الهيموجلوبين` · `إلكترونيًا` · `معمل`.

## The repro

`scripts/print-text-layer-repro.mjs` prints that one line with Chrome's pipeline. Extract the result
with PyMuPDF (or any extractor) and check the probe strings:

```
node scripts/print-text-layer-repro.mjs
python3 -c "import pymupdf; print(pymupdf.open('/tmp/ar-repro-chrome.pdf')[0].get_text())"
```

## What this means for the product

Every artefact that leaves through the print pipeline has the same risk: the report, the receipt, the
manifest, the count sheet, the route sheet and the label sheet. The page a printer produces is correct
today; a stored or emailed PDF is not searchable and not readable by a screen reader.

The fix is a renderer that emits logical order. WeasyPrint does (see the table). WeasyPrint is Python
with native dependencies, and this app deploys as a Next.js project, so the deployment question has to
be answered before the migration starts: can a Python renderer live beside it, at what cost and cold
start, or does the print path become a second service? The alternative is a Node PDF library that
shapes Arabic and writes logical order itself, at the price of laying out six documents twice.

Whichever wins, the acceptance criterion is the same and it is a test, not a screenshot: extract each
generated PDF and assert the probe strings appear exactly. If a string comes back reversed or missing,
the build fails.
