const { setImmediate } = require("node:timers");
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createSystemKeyboard } = require('./systemKeyboard.cjs');

test('switch to web waits for native exit and survives restart; system restarts only one process', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'keyboard-mode-'));
  const file = path.join(dir, 'mode.json');
  const children = [];
  const spawnKeyboard = () => {
    const child = new EventEmitter();
    child.kill = signal => { child.signal = signal; };
    children.push(child); return child;
  };
  const service = createSystemKeyboard({ enabled:true, file, spawnKeyboard });
  try {
    await service.initialize(); assert.equal(children.length, 1);
    let done = false;
    const switching = service.setPreference('web').then(() => {done = true;});
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(done, false); assert.equal(children[0].signal, 'SIGTERM');
    children[0].emit('exit', 0); await switching;
    assert.equal(JSON.parse(await fs.readFile(file, 'utf8')), 'web');
    const reboot = createSystemKeyboard({ enabled:true, file, spawnKeyboard });
    await reboot.initialize(); assert.equal(children.length, 1); reboot.dispose();
    await service.setPreference('system'); assert.equal(children.length, 2);
    await service.setPreference('auto'); assert.equal(children.length, 2);
    await assert.rejects(service.setPreference('shell-command'));
  } finally { service.dispose(); await fs.rm(dir, { recursive:true, force:true }); }
});

test('non-Balena shells never start a native keyboard', async () => {
  const service = createSystemKeyboard({enabled:false, spawnKeyboard:()=>{throw new Error('must not spawn');}});
  await service.initialize(); await assert.rejects(service.setPreference('web')); service.dispose();
});

test('native geometry handles fragmented messages, rejects invalid values and restores viewport on exit', async () => {
  const { PassThrough } = require('node:stream');
  const child = new EventEmitter(); child.stdout = new PassThrough(); child.stdin = new PassThrough(); child.kill = () => {};
  const sent = []; child.stdin.on('data', data => sent.push(JSON.parse(data.toString())));
  const seen = [];
  const service = createSystemKeyboard({enabled:true, file:'/nonexistent/omat-test.json', spawnKeyboard:()=>child, onGeometry:g=>seen.push(g)});
  await service.initialize();
  child.stdout.write('diagnostic\n{"event":"geometry","visible":true,');
  child.stdout.write('"top":400}\n{"event":"geometry","visible":true,"top":-10}\n');
  assert.deepEqual(service.getGeometry(), {visible:true, top:400});
  service.setContext({type:'email', action:'search', inputMode:'execute', value:'private input', url:'secret'});
  assert.deepEqual(sent.at(-1), {type:'email', action:'search', inputMode:'', multiline:false});
  child.emit('exit');
  assert.deepEqual(seen.at(-1), {visible:false, top:0});
  service.dispose();
});
