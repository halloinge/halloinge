const test = require('node:test');
const assert = require('node:assert/strict');
const { keyboardBounds } = require('./keyboardViewport.cjs');
test('keyboard reserves real viewport space and restores full height', () => {
  const display = { bounds: { x:0, y:0, width:1280, height:800 }, scaleFactor:1 };
  assert.equal(keyboardBounds(display, {visible:true, top:400}).height, 400);
  assert.deepEqual(keyboardBounds(display, {visible:false, top:0}), display.bounds);
  assert.equal(keyboardBounds({...display, scaleFactor:2}, {visible:true, top:800}).height, 400);
  assert.equal(keyboardBounds(display, {visible:true, top:2000}).height, 800);
});
