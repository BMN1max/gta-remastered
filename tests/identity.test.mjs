// BMN DRIVE identity: no GTA/Rockstar branding in anything a player sees; attribution stays in README/credits.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
const root = path.resolve(import.meta.dirname, '..'); const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const BANNED = /\bgta\b|gtvi|grand theft|rockstar|leonida|vice city/i;
let passed = 0; const t = (n, f) => { f(); passed++; console.log('ok  -', n); };
t('page, manifest and loading screen carry BMN DRIVE and no GTA/Rockstar/Leonida text', () => {
  for (const f of ['index.html', 'manifest.webmanifest', 'loading-screen.js', 'loading-screen.css', 'assets/loading/gallery.json']) assert.ok(!BANNED.test(read(f).replace(/gtvi-hud/g, 'hud')), f + ' contains old branding');
  assert.match(read('index.html'), /<title>BMN DRIVE<\/title>/); assert.equal(JSON.parse(read('manifest.webmanifest')).name, 'BMN DRIVE');
});
t('HUD shows the world name BMN COAST and hides action-game vitals/wanted stars', () => {
  assert.match(read('index.html'), /hud-area">BMN COAST/); assert.match(read('hud.css'), /bmn-drive \.hud-vitals/); assert.match(read('game.js'), /area:'BMN COAST'/);
});
t('the old artwork loader is not referenced anywhere in the running app', () => {
  for (const f of ['index.html', 'game.js']) assert.ok(!/loading-gallery/.test(read(f)), f + ' references loading-gallery');
});
t('every shipped gallery image (if any) has a credit and licence', () => {
  const g = JSON.parse(read('assets/loading/gallery.json')); for (const s of g.slides) assert.ok(s.credit && s.licence && s.alt);
});
console.log(`\n${passed} tests passed`);
