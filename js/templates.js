// Page sizes and template geometry. Everything is in millimeters with the
// origin at the top left. buildPage() returns plain shapes that both the
// canvas preview and the PDF writer draw, so the two always match.
//
// Shapes: { type: 'line', x1, y1, x2, y2, width, color }
//         { type: 'dot', x, y, size, color }   (size = diameter)

// Tablet screens, from the published resolution and pixels per inch, so that a
// page shown full screen fills the display and 5 mm measures 5 mm.
const screen = (w, h, ppi) => [(w / ppi) * 25.4, (h / ppi) * 25.4];
const TABLETS = {
  ipad: {
    'ipad-pro-13': screen(2064, 2752, 264),
    'ipad-pro-11': screen(1668, 2420, 264),
    'ipad-air-13': screen(2048, 2732, 264),
    'ipad-air-11': screen(1640, 2360, 264),
    'ipad-mini-8.5': screen(1512, 2316, 326), // 2026
    'ipad-mini-8.3': screen(1488, 2266, 326), // 2021 and 2024
  },
  viwoods: {
    aipaper: screen(1920, 2560, 300), // AiPaper and AiPaper Pro
    'aipaper-mini': screen(1440, 1920, 292), // AiPaper Mini and AiPaper Go
  },
};

const SIZES = {
  letter: [215.9, 279.4],
  'half-letter': [139.7, 215.9],
  a4: [210, 297],
  a5: [148, 210],
  ...TABLETS.ipad,
  ...TABLETS.viwoods,
};

const COLORS = { gray: '#b5b5b5', blue: '#8fb0d8', black: '#000000' };
const RED = '#d6453d';
const NUMBER_COLOR = '#595959';
const LINK_COLOR = '#1f5fbf'; // page numbers that can be tapped
const THICKNESS = { fine: 0.1, medium: 0.2, bold: 0.35 };

const MAX_PAGES = 500;

// spacing: [presets], default, min, max.  minMargin: used when the chosen
// margin is smaller, for layouts that look broken when cut by the page edge.
// thumb: width in mm of the sample shown in the paper picker.
const TEMPLATES = {
  blank: { group: 'basic', thumb: 40, draw: () => {} },
  squares: { group: 'basic', thumb: 32, spacing: { presets: [4, 5, 10], value: 5, min: 2, max: 50 }, draw: drawSquares },
  lines: { group: 'basic', thumb: 48, spacing: { presets: [6, 7, 8, 10], value: 8, min: 3, max: 50 }, draw: drawLines },
  dots: { group: 'basic', thumb: 32, spacing: { presets: [4, 5, 10], value: 5, min: 3, max: 50 }, draw: drawDots },
  // Italian primary school rulings: the gaps repeat down the page. The narrow
  // gap holds the body of the letters, the wide ones the strokes above and below.
  'rigo-a': { group: 'school', thumb: 96, draw: (p) => drawRigo(p, [7, 5, 7], true) },
  'rigo-b': { group: 'school', thumb: 96, draw: (p) => drawRigo(p, [7, 3, 7]) },
  'rigo-c': { group: 'school', thumb: 96, draw: (p) => drawRigo(p, [7]) },
  isometric: { group: 'extra', thumb: 36, spacing: { presets: [5, 7, 10], value: 5, min: 3, max: 50 }, draw: drawIsometric },
  graph: { group: 'extra', thumb: 32, draw: drawGraph },
  cornell: { group: 'extra', thumb: 110, spacing: { presets: [6, 7, 8], value: 7, min: 3, max: 20 }, draw: drawCornell },
  music: { group: 'extra', thumb: 64, minMargin: 12, spacing: { presets: [7, 8, 10], value: 8, min: 4, max: 20 }, draw: drawMusic },
  checklist: { group: 'extra', thumb: 60, minMargin: 12, spacing: { presets: [8, 10, 12], value: 10, min: 5, max: 30 }, draw: drawChecklist },
};

function pageSize(size, orientation) {
  const [w, h] = SIZES[size];
  return orientation === 'landscape' ? [h, w] : [w, h];
}

function effectiveMargin(template, margin) {
  return Math.max(margin, TEMPLATES[template].minMargin || 0);
}

function buildPage({ w, h, template, spacing, margin, color, thickness }) {
  const shapes = [];
  const width = THICKNESS[thickness];
  const ink = COLORS[color];
  TEMPLATES[template].draw({
    w, h, m: margin, s: spacing, thickness,
    x0: margin, y0: margin, x1: w - margin, y1: h - margin,
    line(x1, y1, x2, y2, scale = 1, c = ink) {
      shapes.push({ type: 'line', x1, y1, x2, y2, width: width * scale, color: c });
    },
    dot(x, y, size) {
      shapes.push({ type: 'dot', x, y, size, color: ink });
    },
  });
  return shapes;
}

// Where the page number goes. Outer corners alternate for double-sided
// printing: the first sheet side is a right-hand page. `sheetSide` is the
// position in the whole PDF, cover and index included.
function pageNumber({ w, h, margin, position }, number, sheetSide) {
  const text = String(number);
  const edge = Math.max(margin / 2, 6);
  const y = position.startsWith('top') ? edge : h - edge;
  if (position.endsWith('center')) return { text, x: w / 2, y, align: 'center' };
  const side = Math.max(margin, 8);
  return sheetSide % 2 === 0
    ? { text, x: w - side, y, align: 'right' }
    : { text, x: side, y, align: 'left' };
}

// The whole PDF as a list of pages: { shapes, numbers, links }. Numbers are
// { text, x, y, align, color }. Links are
// tappable areas { x, y, w, h, page }, where page is a position in the list.
// `numbers`: print page numbers; `cover`: start with a blank page; `index`: put
// index pages before the others. Cover and index are not counted or numbered.
function buildDocument(options) {
  const { w, h, pages, start, numbers, cover, index } = options;
  const margin = effectiveMargin(options.template, options.margin);
  const shapes = buildPage({ ...options, margin });
  const rows = indexRows(options);
  const indexPages = index ? Math.ceil(pages / rows) : 0;
  const indexStart = cover ? 1 : 0;
  const pagesStart = indexStart + indexPages;

  const list = cover ? [{ shapes: [], numbers: [], links: [] }] : [];
  for (let i = 0; i < indexPages; i++) list.push(buildIndexPage(options, i, rows, pagesStart));
  for (let i = 0; i < pages; i++) {
    const number = pageNumber({ ...options, margin }, start + i, pagesStart + i);
    list.push({
      shapes,
      numbers: numbers ? [{ ...number, color: index ? LINK_COLOR : NUMBER_COLOR }] : [],
      // The link stays in place even when numbers are turned off.
      links: index ? [{ ...tapArea(number, w, h), page: indexStart + Math.floor(i / rows) }] : [],
    });
  }
  return { w, h, indexPages, pages: list };
}

// A finger-sized area around a page number, kept inside the page.
function tapArea({ x, y, align }, w, h) {
  const width = 16;
  const height = 10;
  const left = align === 'center' ? x - width / 2 : align === 'right' ? x - width + 3 : x - 3;
  return {
    x: Math.min(Math.max(left, 0), w - width),
    y: Math.min(Math.max(y - height / 2, 0), h - height),
    w: width,
    h: height,
  };
}

const INDEX_ROW = 8;
const indexMargin = (margin) => Math.max(margin, 12);

function indexRows({ h, margin }) {
  return Math.floor((h - 2 * indexMargin(margin)) / INDEX_ROW + 1e-6);
}

function buildIndexPage({ w, margin, color, thickness, pages, start }, indexPage, rows, pagesStart) {
  const m = indexMargin(margin);
  const numberRight = m + numberWidth(String(start + pages - 1));
  const lineLeft = numberRight + 3;
  const page = { shapes: [], numbers: [], links: [] };
  const first = indexPage * rows;
  for (let i = first; i < Math.min(first + rows, pages); i++) {
    const y = m + (i - first + 1) * INDEX_ROW;
    page.shapes.push({
      type: 'line', x1: lineLeft, y1: y, x2: w - m, y2: y, width: THICKNESS[thickness], color: COLORS[color],
    });
    page.numbers.push({ text: String(start + i), x: numberRight, y: y - 2.2, align: 'right', color: LINK_COLOR });
    page.links.push({ x: m - 4, y: y - INDEX_ROW, w: lineLeft - m + 4, h: INDEX_ROW, page: pagesStart + i });
  }
  return page;
}

// Evenly spaced positions, centered between a and b so that leftovers are
// split equally between the two sides.
function ticks(a, b, step) {
  const count = Math.floor((b - a) / step + 1e-6);
  const first = a + (b - a - count * step) / 2;
  return Array.from({ length: count + 1 }, (_, i) => first + i * step);
}

// With a margin the grid is closed on whole cells; without one the lines run
// off the page.
function gridArea(p, step) {
  const xs = ticks(p.x0, p.x1, step);
  const ys = ticks(p.y0, p.y1, step);
  return p.m > 0
    ? { xs, ys, left: xs[0], right: xs.at(-1), top: ys[0], bottom: ys.at(-1) }
    : { xs, ys, left: 0, right: p.w, top: 0, bottom: p.h };
}

function drawSquares(p) {
  const g = gridArea(p, p.s);
  for (const x of g.xs) p.line(x, g.top, x, g.bottom);
  for (const y of g.ys) p.line(g.left, y, g.right, y);
}

function drawDots(p) {
  const size = { fine: 0.35, medium: 0.5, bold: 0.7 }[p.thickness];
  const inside = (v, max) => v > 1 && v < max - 1;
  const g = gridArea(p, p.s);
  for (const y of g.ys) for (const x of g.xs) {
    if (inside(x, p.w) && inside(y, p.h)) p.dot(x, y, size);
  }
}

function drawLines(p) {
  const top = p.m > 0 ? p.y0 + p.s : (20 * p.h) / 297;
  const bottom = p.m > 0 ? p.y1 : p.h - 10;
  for (let y = top; y <= bottom + 1e-6; y += p.s) p.line(p.x0, y, p.x1, y);
}

function drawRigo(p, gaps, guides = false) {
  const top = Math.max((25 * p.h) / 297, p.y0);
  const bottom = Math.min(p.h - (15 * p.h) / 297, p.y1);
  const period = gaps.reduce((a, b) => a + b);
  const column = (p.x1 - p.x0) / 8;

  if (guides) for (let i = 2; i <= 6; i++) p.line(p.x0 + i * column, p.y0, p.x0 + i * column, p.y1, 0.7);

  let y = top;
  p.line(p.x0, y, p.x1, y);
  while (y + period <= bottom + 1e-6) {
    for (const gap of gaps) {
      y += gap;
      p.line(p.x0, y, p.x1, y);
    }
  }
  for (const x of [p.x0 + column, p.x1 - column]) p.line(x, p.y0, x, p.y1, 2, RED);
}

function drawIsometric(p) {
  const cx = p.w / 2;
  const cy = p.h / 2;
  const slope = Math.tan(Math.PI / 6);
  const column = (p.s * Math.sqrt(3)) / 2;

  const columns = Math.floor((cx - p.x0) / column + 1e-6);
  for (let i = -columns; i <= columns; i++) p.line(cx + i * column, p.y0, cx + i * column, p.y1);

  const reach = Math.ceil((cy + cx * slope) / p.s);
  for (let k = -reach; k <= reach; k++) {
    for (const t of [slope, -slope]) {
      // y = c + t * (x - cx), clipped to the drawing area
      const c = cy + k * p.s;
      const a = cx + (p.y0 - c) / t;
      const b = cx + (p.y1 - c) / t;
      const from = Math.max(p.x0, Math.min(a, b));
      const to = Math.min(p.x1, Math.max(a, b));
      if (to - from > 0.01) p.line(from, c + t * (from - cx), to, c + t * (to - cx));
    }
  }
}

function drawGraph(p) {
  const g = gridArea(p, 10);
  const positions = (list, max) => {
    const out = [];
    const extra = p.m > 0 ? 0 : 10; // without a margin, keep going to the edge
    const cells = Math.round(list.at(-1) - list[0]);
    for (let i = -extra; i <= cells + extra; i++) {
      const v = list[0] + i;
      if (v >= -1e-6 && v <= max + 1e-6) out.push([v, i % 10 === 0 ? 2 : i % 5 === 0 ? 1.2 : 0.5]);
    }
    return out;
  };
  const all = [
    ...positions(g.xs, p.w).map(([x, scale]) => [scale, x, g.top, x, g.bottom]),
    ...positions(g.ys, p.h).map(([y, scale]) => [scale, g.left, y, g.right, y]),
  ];
  // Thin lines first, so the heavier ones stay on top.
  all.sort((a, b) => a[0] - b[0]);
  for (const [scale, ...line] of all) p.line(...line, scale);
}

function drawCornell(p) {
  const height = p.y1 - p.y0;
  const top = p.y0 + height * 0.09;
  const bottom = p.y1 - height * 0.18;
  const cue = p.x0 + (p.x1 - p.x0) * 0.3;
  for (let y = top + p.s; y < bottom - p.s / 2; y += p.s) p.line(cue, y, p.x1, y);
  p.line(p.x0, top, p.x1, top, 2.5);
  p.line(p.x0, bottom, p.x1, bottom, 2.5);
  p.line(cue, top, cue, bottom, 2.5);
}

function drawMusic(p) {
  const pitch = p.s * 2.3;
  const count = Math.max(1, Math.floor((p.y1 - p.y0 - p.s) / pitch + 1e-6) + 1);
  const used = (count - 1) * pitch + p.s;
  const first = p.y0 + (p.y1 - p.y0 - used) / 2;
  for (let i = 0; i < count; i++) {
    for (let j = 0; j < 5; j++) {
      const y = first + i * pitch + (j * p.s) / 4;
      p.line(p.x0, y, p.x1, y);
    }
  }
}

function drawChecklist(p) {
  const box = p.s * 0.5;
  for (let y = p.y0 + p.s; y <= p.y1 + 1e-6; y += p.s) {
    const top = y - box - p.s * 0.12;
    const x = p.x0;
    p.line(x, top, x + box, top, 1.4);
    p.line(x + box, top, x + box, top + box, 1.4);
    p.line(x + box, top + box, x, top + box, 1.4);
    p.line(x, top + box, x, top, 1.4);
    p.line(x + box + p.s * 0.35, y, p.x1, y);
  }
}
