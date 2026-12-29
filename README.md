# Blank PDF generator

Creates printable blank, squared, lined, dotted and other papers as PDF, right in the browser. No server, no dependencies, no build step.

## Use

Open `index.html` in a browser, or host the folder on any static web server.

**Print at 100% ("Actual size")**, not "Fit to page", so that 5 mm squares really measure 5 mm. Most home printers cannot print to the very edge of the sheet: choose a margin if the cut-off lines bother you.

## Papers

- **Everyday:** blank, squares, lines, dots, with adjustable spacing
- **Italian school:** Rigo A (1st and 2nd grade), Rigo B (3rd), Rigo C (4th and 5th)
- **Special:** isometric, graph paper, Cornell notes, music staves, checklist

The Italian rulings repeat gaps of 7-5-7 mm (A), 7-3-7 mm (B) and 7 mm (C). They were measured from published samples of the rulings; there seems to be no public official specification and brands differ slightly. To change them, edit the `drawRigo` calls in `js/templates.js`.

## Page sizes

- **Paper:** A4, A5, Letter, Half Letter
- **iPad:** Pro and Air (13″ and 11″), mini (8.5″ from 2026, and the earlier 8.3″)
- **ViWoods:** AiPaper and AiPaper Pro (10.65″), AiPaper Mini and AiPaper Go (8.2″); each pair has the same screen

Tablet pages match the physical screen, so measurements are exact when a page fills the whole display. App toolbars can make it smaller. To add a tablet, add its resolution and pixels per inch to `TABLETS` in `js/templates.js`, and its name in `js/strings.js`.

## Cover and index

"Add cover page" starts the PDF with a blank page.

"Add index pages" puts an index before the other pages, with one line per page to write on. The numbers link to the pages, and the page number on each page links back to the index. Cover and index are extra: they are not counted or numbered.

## Code

| File | Contents |
|---|---|
| `js/strings.js` | All the text, ready for translation |
| `js/templates.js` | Page sizes, the geometry of each paper and the index, in millimeters |
| `js/pdf.js` | Small PDF writer |
| `js/app.js` | Form, preview, download |

To add a paper, add an entry to `TEMPLATES` with a `draw` function, and its name in `js/strings.js`. The preview and the PDF both pick it up.
