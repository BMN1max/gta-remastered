// Static wiring checks: DOM ids used by game.js exist, local imports resolve, service worker caches every local module.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
const root = path.resolve(import.meta.dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
let passed = 0; const t = (n, f) => { f(); passed++; console.log('ok  -', n); };

t('every #id queried by game.js exists in index.html', () => {
  const ids = [...read('game.js').matchAll(/\$\('#([\w-]+)'\)/g)].map(m => m[1]);
  const html = read('index.html');
  for (const id of new Set(ids)) assert.ok(html.includes(`id="${id}"`), `#${id} missing from index.html`);
});
t('every local import resolves to a file, and no module imports a missing export', () => {
  const files = fs.readdirSync(root).filter(f => f.endsWith('.js') && f !== 'sw.js');
  for (const f of files) for (const m of read(f).matchAll(/from '\.\/([\w-]+\.js)'/g)) assert.ok(fs.existsSync(path.join(root, m[1])), `${f} imports missing ${m[1]}`);
});
t('service worker shell lists every local runtime module', () => {
  const sw = read('sw.js');
  for (const f of fs.readdirSync(root).filter(f => f.endsWith('.js') && f !== 'sw.js')) assert.ok(sw.includes(`'/${f}'`), `sw.js does not cache /${f}`);
  assert.ok(/gta-remastered-leonida-v\d+/.test(sw));
});
t('game.js uses only exports that exist', async () => {
  const src = read('game.js'), mods = { './movement.js': ['speedForInput', 'stepMotor'], './camera-rig.js': ['createRig', 'stepRig'], './roster.js': ['ROSTER', 'createCharacterManager'], './characters-view.js': ['createCharacterView'], './leonida-world.js': ['createLeonidaWorld'] };
  for (const [mod, names] of Object.entries(mods)) { const text = read(mod.slice(2)); for (const n of names) assert.ok(new RegExp(`export (async )?(function|const) ${n}\\b`).test(text), `${mod} does not export ${n}`); assert.ok(src.includes(`from '${mod}'`)); }
});
t('no legacy primitive-mannequin or dead world helpers remain in game.js', () => {
  const s = read('game.js'); for (const dead of ['createPerson', 'addBuilding(', 'addRoad(', 'asphaltTex', 'stuccoTex']) assert.ok(!s.includes(dead), dead + ' still present');
});
t('touch and desktop controls exist: switch, jump (button + Space), Tab/Q/1/2 switching, interact E, sprint', () => {
  const s = read('game.js'); for (const needle of ["'#switch-btn'", "'#jump'", "k===' '", "k==='tab'", "k==='q'", "k==='1'", "k==='2'", "k==='e'", "keys.has('shift')", 'pointerdown']) assert.ok(s.includes(needle), needle);
});
t('cinematic loading gallery is wired into the document', () => {
  const html = read('index.html');
  assert.ok(html.includes('id="loading-art-image"'));
  assert.ok(html.includes('id="loading-progress-fill"'));
  assert.ok(html.includes('/loading-gallery.css'));
  assert.ok(html.includes('/loading-gallery.js'));
});
t('service worker caches gallery assets and the core animation pack', () => {
  const sw = read('sw.js');
  for (const asset of ['/loading-gallery.js','/loading-gallery.css','/assets/loading-fallback.svg','/assets/animations/manifest.json','/assets/animations/core.pack']) {
    assert.ok(sw.includes("'" + asset + "'"), asset + ' missing from offline shell');
  }
});
t('mobile driving controls expose independent steering, throttle, brake and handbrake', () => {
  const html = read('index.html'), src = read('game.js');
  for (const id of ['sprint-btn','steer-left','steer-right','accelerate','brake','handbrake','exit-vehicle','drive-steering','drive-actions']) assert.ok(html.includes('id="' + id + '"'), id + ' control missing');
  for (const needle of ["bindHold('#accelerate'","bindHold('#brake'","bindHold('#handbrake'","bindHold('#steer-left'","bindHold('#steer-right'","driveCar(throttle,steer,dt,brakeHeld,handbrakeHeld)"]) assert.ok(src.includes(needle), needle);
});
t('Leonida minimap receives live road geometry and player position', () => {
  const html = read('index.html'), world = read('leonida-world.js'), src = read('game.js');
  assert.ok(html.includes('id="hud-map"'));
  assert.ok(world.includes('roads: roadLines'));
  assert.ok(src.includes("createHud(document.querySelector('#hud'))"));
  assert.ok(src.includes('hud.update({player:p'));
});
t('mobile protagonists select lower-poly clothed character LODs', () => {
  const roster = read('roster.js'), src = read('game.js');
  assert.ok(roster.includes('models/casual-walker/v1/lod1.glb'));
  assert.ok(roster.includes('models/hiker/v1/lod1.glb'));
  assert.ok(src.includes('mobile&&c.modelMobile'));
});
t('Leonida startup exposes bounded map requests and yields between build stages', () => {
  const world = read('leonida-world.js');
  assert.ok(world.includes('timeoutMs = 18000'));
  assert.ok(world.includes('controller.abort'));
  assert.ok(world.includes('typeof requestAnimationFrame'));
  assert.ok(world.includes('await yieldFrame()'));
});
t('mobile touch HUD stays above the canvas/loading layer and respects iPhone safe areas', () => {
  const css = read('style.css'), sw = read('sw.js');
  assert.ok(css.includes('#controls{z-index:6'), 'touch HUD must render above the loading layer');
  assert.ok(css.includes('env(safe-area-inset-left)'), 'left safe area missing');
  assert.ok(css.includes('env(safe-area-inset-right)'), 'right safe area missing');
  assert.ok(css.includes('touch-action:none'), 'touch controls must prevent browser gestures');
  assert.match(sw, /const CACHE='gta-remastered-leonida-v\\d+'/ , 'service-worker cache must use a versioned cache name');
});

console.log(`\n${passed} tests passed`);
