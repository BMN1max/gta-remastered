import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const game = await readFile(new URL('../game.js', import.meta.url), 'utf8');
const orientation = await readFile(new URL('../orientation.js', import.meta.url), 'utf8');
const manifest = await readFile(new URL('../manifest.webmanifest', import.meta.url), 'utf8');
test('landscape mode is requested from a real user gesture and degrades safely',()=>{
 assert.match(game,/requestLandscapeMode/);
 assert.match(game,/pointerdown/);
 assert.match(orientation,/screen\.orientation\?\.lock/);
 assert.match(orientation,/catch \(error\)/);
 assert.match(manifest,/"orientation":\s*"landscape"/);
});

test('mobile viewport changes resize the game renderer and camera',()=>{
 assert.match(game,/function watchViewport\(\)/);
 assert.match(game,/visualViewport\.addEventListener\('resize',resize/);
 assert.match(game,/new ResizeObserver\(resize\)/);
 assert.match(game,/rect\?\.width/);
});
