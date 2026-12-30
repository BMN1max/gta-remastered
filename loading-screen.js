/* BMN DRIVE — premium loading screen (gallery + REAL progress).
   - Progress comes from the actual initialisation stages in game.js, never from a timer.
   - Slides come from assets/loading/gallery.json; every slide must carry a credit and a licence.
   - With no slides (or any failure) a branded fallback is shown; the loading screen can never block the game.
   Pure helpers are exported for unit tests. */

export const STAGES = { renderer: 0.05, cache: 0.05, world: 0.6, characters: 0.2, ui: 0.1 };

export function createProgress(weights = STAGES) {
  const done = {}, total = Object.values(weights).reduce((a, b) => a + b, 0);
  return {
    complete(name) { if (name in weights) done[name] = 1; },
    partial(name, f) { if (name in weights) done[name] = Math.max(done[name] || 0, Math.min(1, Math.max(0, f))); },
    value() { let v = 0; for (const [k, w] of Object.entries(weights)) v += w * (done[k] || 0); return Math.min(1, v / total); }
  };
}

const SAFE_FILE = /^[\w./-]+\.(?:jpe?g|png|webp|avif)$/i;
/* Returns { slides, errors }. A slide is accepted only with file, alt, credit and licence. */
export function validateGallery(json) {
  const slides = [], errors = [];
  if (!json || !Array.isArray(json.slides)) return { slides, errors: ['gallery.json has no slides array'] };
  json.slides.forEach((s, i) => {
    const bad = m => errors.push(`slide ${i}: ${m}`);
    if (!s || typeof s !== 'object') return bad('not an object');
    if (typeof s.file !== 'string' || !SAFE_FILE.test(s.file) || s.file.includes('..') || /^(?:[a-z]+:)?\/\//i.test(s.file)) return bad('file must be a local image path');
    for (const k of ['alt', 'credit', 'licence']) if (typeof s[k] !== 'string' || !s[k].trim()) return bad(`missing ${k}`);
    const focus = f => Array.isArray(f) && f.length === 2 && f.every(n => Number.isFinite(n) && n >= 0 && n <= 100) ? f : [50, 50];
    slides.push({ file: s.file, alt: s.alt, credit: s.credit, licence: s.licence, focus: focus(s.focus), focusPortrait: focus(s.focusPortrait || s.focus) });
  });
  return { slides, errors };
}
export const nextIndex = (i, n) => (n > 0 ? (i + 1) % n : 0);

export function createLoadingScreen(doc, { fetchImpl = (...a) => fetch(...a), galleryUrl = 'assets/loading/gallery.json', intervalMs = 5500 } = {}) {
  const root = doc?.getElementById?.('loading'); const progress = createProgress();
  const fill = doc?.getElementById?.('ls-fill'), pct = doc?.getElementById?.('ls-pct'), label = doc?.getElementById?.('ls-label'), stage = doc?.getElementById?.('ls-slides');
  let shown = 0, raf = null, timer = null, slides = [], idx = -1, layer = 0, finished = false;
  const reduced = !!doc?.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
  root?.classList.add('ls');
  const paint = () => {
    const target = progress.value(); shown += (target - shown) * 0.12; if (target - shown < 0.002) shown = target;     // eases forward, never back
    if (fill) fill.style.transform = `scaleX(${shown})`; if (pct) pct.textContent = Math.round(shown * 100) + '%';
    if (shown < 1 || !finished) raf = doc.defaultView.requestAnimationFrame?.(paint);
  };
  if (doc?.defaultView?.requestAnimationFrame) raf = doc.defaultView.requestAnimationFrame(paint);

  async function show(i) {
    const s = slides[i]; if (!s || !stage) return;
    try { const img = new doc.defaultView.Image(); img.src = s.file; await img.decode(); } catch { return; }              // never show a broken/undecoded image
    const els = stage.children, next = els[(layer + 1) % els.length], cur = els[layer];
    next.style.backgroundImage = `url("${s.file}")`; next.style.setProperty('--fx', s.focus[0] + '%'); next.style.setProperty('--fy', s.focus[1] + '%');
    next.style.setProperty('--pfx', s.focusPortrait[0] + '%'); next.style.setProperty('--pfy', s.focusPortrait[1] + '%'); next.setAttribute('aria-label', s.alt);
    next.classList.add('on'); cur.classList.remove('on'); layer = (layer + 1) % els.length; idx = i;
    root?.setAttribute('data-credit', `${s.credit} — ${s.licence}`);
  }
  (async () => {
    try {
      const r = await fetchImpl(galleryUrl); if (!r.ok) throw new Error('HTTP ' + r.status);
      const v = validateGallery(await r.json()); slides = v.slides; if (v.errors.length) console.warn('[loading] gallery issues:', v.errors);
    } catch (e) { console.info('[loading] no gallery (' + e.message + '); using the branded fallback'); }
    if (!slides.length) { root?.classList.add('ls-fallback'); return; }
    await show(0); if (slides.length > 1 && !reduced) timer = doc.defaultView.setInterval(() => { if (!finished) show(nextIndex(idx, slides.length)); }, intervalMs);
  })();

  return {
    progress,
    stage(name, text) { progress.complete(name); if (label && text) label.textContent = text; },
    partial(name, f, text) { progress.partial(name, f); if (label && text) label.textContent = text; },
    finish() { finished = true; for (const k of Object.keys(STAGES)) progress.complete(k); if (fill) fill.style.transform = 'scaleX(1)'; if (pct) pct.textContent = '100%'; clearInterval(timer); if (raf) doc.defaultView.cancelAnimationFrame?.(raf); },
    get slides() { return slides; }
  };
}
