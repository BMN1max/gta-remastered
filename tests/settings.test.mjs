import assert from 'node:assert/strict';
import fs from 'node:fs';
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const game=fs.readFileSync(new URL('../game.js',import.meta.url),'utf8');
const settings=fs.readFileSync(new URL('../settings.js',import.meta.url),'utf8');
const sw=fs.readFileSync(new URL('../sw.js',import.meta.url),'utf8');
for(const id of ['settings-open','settings-panel','settings-close','settings-done','camera-sensitivity','control-size','control-opacity','left-handed','show-controls','edit-layout','reset-layout','graphics-quality','show-minimap','large-text','high-contrast','color-assist','reduce-motion','invert-look-y','show-hud','show-minimap-hud','hud-opacity','mobile-controls'])assert.ok(html.includes('id="'+id+'"'),id+' missing');
assert.ok(game.includes("createSettings({onSensitivity:"));
assert.ok(game.includes('cameraSensitivity'));
assert.ok(game.includes("'/settings.js'")===false || sw.includes("'/settings.js'"));
assert.ok(sw.includes("'/settings.js'"),'settings module missing from offline cache');
for(const key of ['sensitivity','size','opacity','leftHanded','positions','cameraFollow','quality','minimap','largeText','highContrast','colorAssist','reduceMotion','invertLookY','showHud','hudOpacity'])assert.ok(settings.includes(key),key+' not persisted');
assert.ok(settings.includes('setEditing')&&settings.includes('pointermove'),'touch layout editor missing');
console.log('mobile settings tests passed');

assert.ok(game.includes('invertLookY?-1:1'),'vertical look inversion is not wired');
assert.ok(game.includes('reduceMotion:reduceCameraMotion'),'reduced camera motion is not wired');
assert.ok(settings.includes('data-colorAssist'),'color assistance class is not applied');
console.log('expanded settings wiring checks passed');
