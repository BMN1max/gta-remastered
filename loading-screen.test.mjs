import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { STAGES, createProgress, validateGallery, nextIndex, createLoadingScreen } from '../loading-screen.js';

const root = path.resolve(import.meta.dirname, '..');
let passed = 0; const t = async (n, f) => { await f(); passed++; console.log('ok  -', n); };

await t('progress is driven by completed stages, is monotone, bounded 0..1, and weights sum to 1', () => {
  assert.ok(Math.abs(Object.values(STAGES).reduce((a, b) => a + b, 0) - 1) < 1e-9);
  const p = createProgress(); assert.equal(p.value(), 0); let last = 0;
  for (const s of Object.keys(STAGES)) { p.partial(s, 0.5); assert.ok(p.value() >= last); last = p.value(); p.complete(s); assert.ok(p.value() >= last); last = p.value(); }
  assert.ok(Math.abs(p.value() - 1) < 1e-9); p.partial('world', 0.1); assert.ok(p.value() <= 1); p.complete('nonexistent'); p.partial('nope', 2); assert.ok(p.value() <= 1);
});
await t('a partial value never moves a stage backwards', () => { const p = createProgress(); p.partial('world', 0.8); const v = p.value(); p.partial('world', 0.2); assert.equal(p.value(), v); });
await t('gallery validation: accepts licensed local images only; rejects remote URLs, traversal, missing credit/licence, odd types', () => {
  const ok = { file: 'assets/loading/car1.jpg', alt: 'Silver coupe at dusk', credit: 'Jane Doe', licence: 'own work' };
  const r = validateGallery({ slides: [ok, { ...ok, file: 'https://cdn.example.com/x.jpg' }, { ...ok, file: '../secret.jpg' }, { ...ok, file: '//evil.test/a.png' }, { ...ok, credit: '' }, { ...ok, licence: undefined }, { ...ok, file: 'assets/loading/x.svg' }, null, 'str', { ...ok, file: 'assets/loading/car2.webp', focus: [30, 70], focusPortrait: [150, 0] }] });
  assert.equal(r.slides.length, 2); assert.equal(r.errors.length, 8); assert.deepEqual(r.slides[1].focus, [30, 70]); assert.deepEqual(r.slides[1].focusPortrait, [50, 50], 'out-of-range focus falls back to centre');
  assert.deepEqual(validateGallery(null).slides, []); assert.deepEqual(validateGallery({ slides: 'x' }).slides, []);
});
await t('slide rotation wraps and tolerates an empty gallery', () => { assert.equal(nextIndex(0, 3), 1); assert.equal(nextIndex(2, 3), 0); assert.equal(nextIndex(0, 0), 0); });
await t('the shipped gallery.json is valid, empty until licensed photos are added, and every listed file exists', () => {
  const g = JSON.parse(fs.readFileSync(path.join(root, 'assets/loading/gallery.json'), 'utf8')), v = validateGallery(g);
  assert.equal(v.errors.length, 0); for (const s of v.slides) assert.ok(fs.existsSync(path.join(root, s.file)), s.file + ' missing');
});
const fakeDoc = () => {
  const mk = () => { const s = new Set(); return { style: { setProperty(k, v) { this[k] = v; } }, classList: { add: c => s.add(c), remove: c => s.delete(c), has: c => s.has(c) }, textContent: '', attrs: {}, setAttribute(k, v) { this.attrs[k] = v; } }; };
  const els = { loading: mk(), 'ls-fill': mk(), 'ls-pct': mk(), 'ls-label': mk() }; els['ls-slides'] = { children: [mk(), mk()] };
  class Img { set src(v) { this._s = v; } decode() { return this._s.includes('broken') ? Promise.reject(new Error('bad')) : Promise.resolve(); } }
  return { els, getElementById: id => els[id], defaultView: { Image: Img, matchMedia: () => ({ matches: false }), requestAnimationFrame: () => 1, cancelAnimationFrame() {}, setInterval: () => 7 } };
};
const tick = () => new Promise(r => setTimeout(r, 5));
await t('with no gallery the branded fallback is used and the screen never throws', async () => {
  const d = fakeDoc(), ls = createLoadingScreen(d, { fetchImpl: async () => ({ ok: false, status: 404 }) }); await tick();
  assert.ok(d.els.loading.classList.has('ls') && d.els.loading.classList.has('ls-fallback')); ls.stage('renderer', 'Starting engine…'); assert.equal(d.els['ls-label'].textContent, 'Starting engine…');
});
await t('with an empty slides list the fallback is used too', async () => { const d = fakeDoc(); createLoadingScreen(d, { fetchImpl: async () => ({ ok: true, json: async () => ({ slides: [] }) }) }); await tick(); assert.ok(d.els.loading.classList.has('ls-fallback')); });
await t('first slide is decoded and shown with its focus and credit; a broken image is skipped, not shown', async () => {
  const d = fakeDoc(), g = { slides: [{ file: 'assets/loading/a.jpg', alt: 'A', credit: 'C', licence: 'L', focus: [20, 40], focusPortrait: [60, 10] }] };
  const ls = createLoadingScreen(d, { fetchImpl: async () => ({ ok: true, json: async () => g }) }); await tick(); await tick();
  const on = d.els['ls-slides'].children.find(c => c.classList.has('on')); assert.ok(on); assert.equal(on.style.backgroundImage, 'url("assets/loading/a.jpg")'); assert.equal(on.style['--fx'], '20%'); assert.equal(on.style['--pfy'], '10%'); assert.equal(d.els.loading.attrs['data-credit'], 'C — L'); assert.equal(ls.slides.length, 1);
  const d2 = fakeDoc(); createLoadingScreen(d2, { fetchImpl: async () => ({ ok: true, json: async () => ({ slides: [{ ...g.slides[0], file: 'assets/loading/broken.jpg' }] }) }) }); await tick(); await tick();
  assert.ok(!d2.els['ls-slides'].children.some(c => c.classList.has('on')), 'undecodable image is not displayed');
});
await t('finish() fills the bar to 100 % and completes every stage', async () => {
  const d = fakeDoc(), ls = createLoadingScreen(d, { fetchImpl: async () => ({ ok: false }) }); ls.stage('world'); assert.ok(ls.progress.value() < 1); ls.finish();
  assert.equal(ls.progress.value(), 1); assert.equal(d.els['ls-pct'].textContent, '100%'); assert.equal(d.els['ls-fill'].style.transform, 'scaleX(1)');
});
await t('a missing DOM never crashes the loader (headless / test environments)', async () => { const ls = createLoadingScreen({ getElementById: () => null }, { fetchImpl: async () => { throw new Error('offline'); } }); ls.stage('world', 'x'); ls.finish(); await tick(); });
await t('game.js reports REAL stages in order and cannot be blocked by the loader', () => {
  const g = fs.readFileSync(path.join(root, 'game.js'), 'utf8'), at = s => g.indexOf(s);
  assert.ok(at("ls.stage('renderer'") > 0 && at("ls?.stage('cache'") > at("ls.stage('renderer'") && at("ls?.stage('world'") > at('await createWorld()') && at("ls?.stage('characters'") > at('await waitForViews') && at('ls?.finish()') > at("ls?.stage('ui'"));
  assert.match(g, /try\{ls=createLoadingScreen\(document\)/); assert.match(g, /performance\.now\(\)-t0>timeoutMs/);
});
console.log(`\n${passed} tests passed`);
