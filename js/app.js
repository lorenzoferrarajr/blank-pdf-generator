(() => {
  const STORAGE_KEY = 'blank-pdf-generator';
  const DEFAULTS = {
    template: 'squares', size: 'a4', orientation: 'portrait', pages: 20,
    margin: 0, color: 'gray', thickness: 'medium',
    numbers: false, position: 'bottom-center', start: 1, cover: false, index: false, spacing: {},
  };

  const $ = (id) => document.getElementById(id);
  const form = $('form');
  const canvas = $('preview');
  const stage = $('stage');
  const spacingInput = $('spacing');
  let previewIndex = 0;

  // ---------- Text ----------

  document.documentElement.lang = LANG;
  document.title = T.title;
  for (const el of document.querySelectorAll('[data-t]')) el.textContent = T[el.dataset.t];
  for (const el of document.querySelectorAll('[data-t-label]')) el.setAttribute('aria-label', T[el.dataset.tLabel]);

  // ---------- State ----------

  function load() {
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(STORAGE_KEY)) || {}; } catch { /* unavailable or corrupt */ }
    const s = { ...DEFAULTS, ...saved };
    const oneOf = (key, allowed) => { if (!allowed.includes(s[key])) s[key] = DEFAULTS[key]; };
    oneOf('template', Object.keys(TEMPLATES));
    oneOf('size', Object.keys(SIZES));
    oneOf('orientation', ['portrait', 'landscape']);
    oneOf('margin', [0, 5, 10, 15, 20]);
    oneOf('color', Object.keys(COLORS));
    oneOf('thickness', Object.keys(THICKNESS));
    oneOf('position', ['bottom-center', 'bottom-outer', 'top-outer']);
    s.numbers = s.numbers === true;
    s.cover = s.cover === true;
    s.index = s.index === true;
    s.pages = wholeNumber(s.pages, 1, MAX_PAGES) ?? DEFAULTS.pages;
    s.start = wholeNumber(s.start, 0, 9999) ?? DEFAULTS.start;
    const spacing = {};
    for (const [id, t] of Object.entries(TEMPLATES)) {
      if (t.spacing) spacing[id] = inRange(s.spacing?.[id], t.spacing) ?? t.spacing.value;
    }
    s.spacing = spacing;
    return s;
  }

  function save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch { /* private mode */ }
  }

  function wholeNumber(value, min, max) {
    const n = value === '' || value == null ? NaN : Number(value);
    return Number.isInteger(n) && n >= min && n <= max ? n : null;
  }

  function inRange(value, { min, max }) {
    const n = value === '' || value == null ? NaN : Number(value);
    return n >= min && n <= max ? n : null;
  }

  const state = load();

  // ---------- Page description, shared by preview and PDF ----------

  function describe() {
    const [w, h] = pageSize(state.size, state.orientation);
    return buildDocument({ ...state, w, h, spacing: state.spacing[state.template] });
  }

  // ---------- Drawing on canvas ----------

  function paint(target, page, cssWidth) {
    const ratio = window.devicePixelRatio || 1;
    const scale = (cssWidth * ratio) / page.w;
    target.width = Math.round(page.w * scale);
    target.height = Math.round(page.h * scale);
    target.style.width = `${cssWidth}px`;
    const ctx = target.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, target.width, target.height);
    ctx.scale(scale, scale);
    const hairline = 0.6 / scale;
    for (const s of page.shapes) {
      ctx.beginPath();
      if (s.type === 'dot') {
        ctx.fillStyle = s.color;
        ctx.arc(s.x, s.y, Math.max(s.size / 2, hairline), 0, 2 * Math.PI);
        ctx.fill();
      } else {
        ctx.strokeStyle = s.color;
        ctx.lineWidth = Math.max(s.width, hairline);
        ctx.moveTo(s.x1, s.y1);
        ctx.lineTo(s.x2, s.y2);
        ctx.stroke();
      }
    }
    for (const number of page.numbers) {
      const width = numberWidth(number.text);
      const left = { left: number.x, center: number.x - width / 2, right: number.x - width }[number.align];
      ctx.fillStyle = '#fff';
      ctx.fillRect(left - 1, number.y - 2, width + 2, 4);
      ctx.fillStyle = number.color;
      ctx.font = `${NUMBER_SIZE / PT_PER_MM}px Helvetica, Arial, sans-serif`;
      ctx.fillText(number.text, left, number.y + 1.15);
    }
  }

  function drawPreview() {
    const { w, h, pages } = describe();
    const page = { w, h, ...pages[previewIndex] };
    const room = stage.getBoundingClientRect();
    const width = Math.floor(Math.min(room.width, (room.height * page.w) / page.h));
    if (width <= 0) return;
    paint(canvas, page, width);
    const percent = (value, whole) => `${(value / whole) * 100}%`;
    $('links').replaceChildren(...page.links.map((link) => {
      const button = Object.assign(document.createElement('button'), { type: 'button', title: T.goTo(link.page + 1) });
      button.dataset.page = link.page;
      Object.assign(button.style, {
        left: percent(link.x, w), top: percent(link.y, h), width: percent(link.w, w), height: percent(link.h, h),
      });
      return button;
    }));
  }

  function drawThumbnails() {
    for (const [id, t] of Object.entries(TEMPLATES)) {
      const w = t.thumb;
      const h = w * 0.7;
      const shapes = buildPage({
        w, h, template: id, spacing: t.spacing?.value,
        margin: t.minMargin ? 5 : 0, color: 'blue', thickness: 'medium',
      });
      paint(form.querySelector(`[data-thumb="${id}"]`), { w, h, shapes, numbers: [] }, 92);
    }
  }

  // ---------- Controls ----------

  function buildTemplatePicker() {
    for (const [group, label] of Object.entries(T.groups)) {
      const section = document.createElement('div');
      section.className = 'paper-group';
      const heading = document.createElement('h3');
      heading.textContent = label;
      const tiles = document.createElement('div');
      tiles.className = 'tiles';
      for (const [id, t] of Object.entries(TEMPLATES)) {
        if (t.group !== group) continue;
        const text = T.templates[id];
        const tile = document.createElement('label');
        tile.className = 'tile';
        const input = Object.assign(document.createElement('input'), { type: 'radio', name: 'template', value: id });
        const thumb = document.createElement('canvas');
        thumb.dataset.thumb = id;
        thumb.setAttribute('aria-hidden', 'true');
        const name = Object.assign(document.createElement('span'), { className: 'tile-name', textContent: text.name });
        tile.append(input, thumb, name);
        if (text.note) tile.append(Object.assign(document.createElement('small'), { textContent: text.note }));
        tiles.append(tile);
      }
      section.append(heading, tiles);
      $('templates').append(section);
    }
  }

  function buildTabletPicker() {
    for (const [group, sizes] of Object.entries(TABLETS)) {
      const heading = Object.assign(document.createElement('h3'), { textContent: T.tablets[group] });
      const tiles = Object.assign(document.createElement('div'), { className: 'tiles' });
      for (const id of Object.keys(sizes)) {
        const tile = Object.assign(document.createElement('label'), { className: 'tile' });
        const input = Object.assign(document.createElement('input'), { type: 'radio', name: 'size', value: id });
        tile.append(input, Object.assign(document.createElement('span'), { className: 'tile-name', textContent: T.sizes[id] }));
        tiles.append(tile);
      }
      $('tablets').append(heading, tiles);
    }
  }

  function fillControls() {
    for (const key of ['template', 'size', 'orientation', 'color', 'thickness']) form.elements[key].value = state[key];
    form.elements.margin.value = String(state.margin);
    form.elements.position.value = state.position;
    form.elements.pages.value = state.pages;
    form.elements.start.value = state.start;
    form.elements.numbers.checked = state.numbers;
    form.elements.cover.checked = state.cover;
    form.elements.index.checked = state.index;
    fillSpacing();
  }

  function fillSpacing() {
    const { spacing } = TEMPLATES[state.template];
    $('spacing-row').hidden = !spacing;
    if (!spacing) return;
    $('spacing-label').textContent = T.templates[state.template].spacing;
    $('spacing-presets').replaceChildren(...spacing.presets.map((mm) => {
      const button = Object.assign(document.createElement('button'), { type: 'button', textContent: `${mm} mm` });
      button.dataset.mm = mm;
      return button;
    }));
    Object.assign(spacingInput, { min: spacing.min, max: spacing.max, value: state.spacing[state.template] });
    markPreset();
  }

  function markPreset() {
    for (const b of $('spacing-presets').children) {
      b.setAttribute('aria-pressed', String(Number(b.dataset.mm) === state.spacing[state.template]));
    }
  }

  function refresh() {
    const { pages, indexPages } = describe();
    previewIndex = Math.min(previewIndex, pages.length - 1);
    $('number-options').hidden = !state.numbers;
    $('page-of').textContent = T.pageOf(previewIndex + 1, pages.length);
    $('prev').disabled = previewIndex === 0;
    $('next').disabled = previewIndex === pages.length - 1;
    const mm = state.spacing[state.template];
    const paper = T.templates[state.template].name + (mm ? ` ${mm} mm` : '');
    $('summary').textContent = T.summary(state.pages, state.cover, indexPages, T.sizes[state.size], paper);
    drawPreview();
    save();
  }

  // While typing, unusable values are ignored; on leaving the field it is
  // brought back into range.
  function readNumber(input, commit, whole) {
    const min = Number(input.min);
    const max = Number(input.max);
    const n = Number(input.value);
    const valid = input.value !== '' && n >= min && n <= max && (!whole || Number.isInteger(n));
    if (valid) return n;
    if (!commit || input.value === '') return null;
    const fixed = Math.min(max, Math.max(min, whole ? Math.round(n) : n));
    input.value = fixed;
    return fixed;
  }

  function onChange(event) {
    const el = event.target;
    const commit = event.type === 'change';
    if (el.type === 'number') {
      const n = readNumber(el, commit, el !== spacingInput);
      if (el === spacingInput) {
        if (n !== null) state.spacing[state.template] = n;
        else if (commit) el.value = state.spacing[state.template];
        markPreset();
      } else if (n !== null) state[el.name] = n;
      else if (commit) el.value = state[el.name];
    } else if (el.type === 'checkbox') state[el.name] = el.checked;
    else if (el.name === 'margin') state.margin = Number(el.value);
    else state[el.name] = el.value;
    if (el.name === 'template') fillSpacing();
    if (el.name === 'cover') previewIndex = 0;
    if (el.name === 'index') {
      previewIndex = state.cover ? 1 : 0;
      // On paper an index is no use without page numbers.
      if (el.checked) form.elements.numbers.checked = state.numbers = true;
    }
    $('status').textContent = '';
    refresh();
  }

  function fileName() {
    const mm = state.spacing[state.template];
    return [
      state.size,
      state.orientation === 'landscape' && 'landscape',
      state.template,
      mm && `${mm}mm`,
      `${state.pages}p`,
      state.cover && 'cover',
      state.index && 'index',
    ].filter(Boolean).join('-') + '.pdf';
  }

  function download() {
    const bytes = createPdf(describe());
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
    const link = Object.assign(document.createElement('a'), { href: url, download: fileName() });
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    $('status').textContent = T.downloaded(link.download);
  }

  // ---------- Start ----------

  buildTemplatePicker();
  buildTabletPicker();
  fillControls();
  drawThumbnails();
  refresh();

  form.addEventListener('input', onChange);
  form.addEventListener('change', onChange);
  form.addEventListener('submit', (event) => { event.preventDefault(); download(); });
  $('spacing-presets').addEventListener('click', (event) => {
    if (!event.target.dataset.mm) return;
    state.spacing[state.template] = Number(event.target.dataset.mm);
    spacingInput.value = event.target.dataset.mm;
    markPreset();
    refresh();
  });
  $('prev').addEventListener('click', () => { previewIndex--; refresh(); });
  $('next').addEventListener('click', () => { previewIndex++; refresh(); });
  $('links').addEventListener('click', (event) => {
    if (!event.target.dataset.page) return;
    const from = previewIndex;
    previewIndex = Number(event.target.dataset.page);
    refresh();
    // Keep keyboard focus on the link that leads back.
    $('links').querySelector(`[data-page="${from}"]`)?.focus();
  });
  new ResizeObserver(drawPreview).observe(stage);
})();
