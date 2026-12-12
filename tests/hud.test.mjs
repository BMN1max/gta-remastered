import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const [hud, game, world, index, css] = await Promise.all([
 readFile(new URL('../hud.js', import.meta.url), 'utf8'),
 readFile(new URL('../game.js', import.meta.url), 'utf8'),
 readFile(new URL('../leonida-world.js', import.meta.url), 'utf8'),
 readFile(new URL('../index.html', import.meta.url), 'utf8'),
 readFile(new URL('../hud.css', import.meta.url), 'utf8')
]);
test('HUD module and game integration are present',()=>{
 assert.match(hud,/export function createHud/);
 assert.match(game,/createHud/);
 assert.match(game,/hud\.update/);
 assert.match(index,/id="gtvi-hud"/);
 assert.match(index,/hud\.css/);
 assert.match(css,/#gtvi-hud/);
});
test('3D world render is not blocked by optional HUD updates',()=>{\n const renderAt=game.indexOf('renderer.render(scene,camera)');\n const hudAt=game.indexOf('hud.update(');\n assert.ok(renderAt>=0 && hudAt>renderAt);\n assert.match(game,/HUD disabled; continuing to render the Leonida world/);\n});\ntest('HUD map consumes live world road geometry',()=>{
 assert.match(hud,/world\?\.roads/);
 assert.match(world,/roads: roadList/);
});
test('HUD does not show fake ammunition or race results',()=>{
 assert.doesNotMatch(hud,/ammo-count|LAP|8 \/ 16/);
 assert.match(hud,/state\.driving/);
});
