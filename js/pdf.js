// A minimal PDF writer: just lines, dots, page numbers and links between
// pages. Pages that use the same shapes share them, so 500 pages stay small.

const NUMBER_SIZE = 9; // points
const DIGIT_WIDTH = 0.556; // Helvetica digits, as a fraction of the font size
const PT_PER_MM = 72 / 25.4;

function numberWidth(text) {
  return (text.length * DIGIT_WIDTH * NUMBER_SIZE) / PT_PER_MM;
}

function createPdf({ w, h, pages }) {
  const fmt = (n) => String(Number(n.toFixed(3)));
  const pt = (mm) => fmt(mm * PT_PER_MM);
  const X = pt;
  const Y = (y) => pt(h - y); // PDF counts from the bottom
  const rgb = (hex) => [1, 3, 5].map((i) => fmt(parseInt(hex.slice(i, i + 2), 16) / 255)).join(' ');

  function drawShapes(shapes) {
    const out = [];
    let style = '';
    for (const s of shapes) {
      const dot = s.type === 'dot';
      const next = `${rgb(s.color)} RG ${pt(dot ? s.size : s.width)} w ${dot ? 1 : 0} J`;
      if (next !== style) {
        if (style) out.push('S');
        out.push(next);
        style = next;
      }
      // A zero-length line with round caps is a filled circle.
      out.push(dot
        ? `${X(s.x)} ${Y(s.y)} m ${X(s.x)} ${Y(s.y)} l`
        : `${X(s.x1)} ${Y(s.y1)} m ${X(s.x2)} ${Y(s.y2)} l`);
    }
    if (style) out.push('S');
    return out.join('\n');
  }

  function drawNumber({ text, x, y, align, color }) {
    const width = numberWidth(text);
    const left = align === 'center' ? x - width / 2 : align === 'right' ? x - width : x;
    // White patch, so the number stays readable on top of a grid.
    return [
      `1 1 1 rg ${X(left - 1)} ${Y(y + 2)} ${pt(width + 2)} ${pt(4)} re f`,
      `BT ${rgb(color)} rg /F1 ${NUMBER_SIZE} Tf ${X(left)} ${Y(y + 1.15)} Td (${text}) Tj ET`,
    ].join('\n');
  }

  const objects = [];
  const add = (body) => objects.push(body); // returns the object number
  const stream = (data) => add(`<< /Length ${data.length} >>\nstream\n${data}\nendstream`);

  // PrintScaling /None asks the viewer to print at actual size.
  add('<< /Type /Catalog /Pages 2 0 R /ViewerPreferences << /PrintScaling /None >> >>');
  add(''); // page tree, filled in once the pages exist
  const font = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const info = add('<< /Producer (Blank PDF generator) >>');

  // Links need the object number of their target, so reserve all pages first.
  const kids = pages.map(() => add(''));
  const drawLink = (link) => '<< /Type /Annot /Subtype /Link /Border [0 0 0] /F 4'
    + ` /Rect [${X(link.x)} ${Y(link.y + link.h)} ${X(link.x + link.w)} ${Y(link.y)}]`
    + ` /Dest [${kids[link.page]} 0 R /XYZ 0 ${pt(h)} null] >>`;

  const drawn = new Map(); // shapes -> object number
  pages.forEach(({ shapes, numbers, links }, i) => {
    if (!drawn.has(shapes)) drawn.set(shapes, stream(drawShapes(shapes)));
    const contents = [drawn.get(shapes)];
    if (numbers.length) contents.push(stream(numbers.map(drawNumber).join('\n')));
    objects[kids[i] - 1] = `<< /Type /Page /Parent 2 0 R /Contents [${contents.map((n) => `${n} 0 R`).join(' ')}]`
      + (links.length ? ` /Annots [${links.map(drawLink).join('\n')}]` : '') + ' >>';
  });
  objects[1] = `<< /Type /Pages /Count ${pages.length} /MediaBox [0 0 ${pt(w)} ${pt(h)}]`
    + ` /Resources << /Font << /F1 ${font} 0 R >> >> /Kids [${kids.map((n) => `${n} 0 R`).join(' ')}] >>`;

  const parts = ['%PDF-1.6\n%\xe2\xe3\xcf\xd3\n'];
  let length = parts[0].length;
  const offsets = objects.map((body, i) => {
    const at = length;
    const chunk = `${i + 1} 0 obj\n${body}\nendobj\n`;
    parts.push(chunk);
    length += chunk.length;
    return at;
  });
  parts.push(
    `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`,
    ...offsets.map((n) => `${String(n).padStart(10, '0')} 00000 n \n`),
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info ${info} 0 R >>\nstartxref\n${length}\n%%EOF\n`);

  // One character is one byte: everything above is Latin-1.
  return Uint8Array.from(parts.join(''), (c) => c.charCodeAt(0));
}
