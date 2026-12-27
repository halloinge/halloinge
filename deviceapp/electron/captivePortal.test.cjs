const test = require("node:test");
const assert = require("node:assert/strict");
const { isPortalUrl } = require("./captivePortal.cjs");
test("portal redirects stay in HTTP(S), never local files or external protocol handlers", () => {
  for (const url of ["http://192.168.1.1/login", "https://login.school.edu/", "http://[fe80::1]/"]) assert.equal(isPortalUrl(url), true);
  for (const url of ["file:///etc/passwd", "javascript:alert(1)", "data:text/html,test", "omat://open", "https://user:secret@example.edu", "bad"]) assert.equal(isPortalUrl(url), false);
});
const { EventEmitter } = require("node:events");
const { createCaptivePortal } = require("./captivePortal.cjs");
function fixture(check = async () => ({connectivity:"full"})) {
  const views = [], handlers = new Map(), partitions = [];
  class View {
    constructor(options) {
      this.options = options;
      this.webContents = Object.assign(new EventEmitter(), {
        mainFrame: {}, destroyed: false,
        setWindowOpenHandler(handler) { this.popup = handler; },
        async loadURL(url) { this.mainFrame.url = url; },
        isDestroyed() { return this.destroyed; }, close() { this.destroyed = true; },
        send() {}, focus() { this.focused = true; },
        async insertText(text) { assert.equal(this.focused, true); this.text = text; },
      });
      views.push(this);
    }
    setBounds(bounds) { this.bounds = bounds; }
  }
  const contentView = Object.assign(new EventEmitter(), {getBounds:()=>({width:1280,height:720}),addChildView(){},removeChildView(){}});
  const controller = createCaptivePortal({window:{contentView},WebContentsView:View,
    ipcMain:{handle:(name,fn)=>handlers.set(name,fn),removeHandler:name=>handlers.delete(name)},
    session:{fromPartition(name){ const s=Object.assign(new EventEmitter(),{name,setPermissionRequestHandler(fn){this.permission=fn;},setPermissionCheckHandler(fn){this.permissionCheck=fn;},async clearStorageData(){this.cleared=true;}});partitions.push(s);return s;}},
    wifi:{check},beforeInput:()=>{},
  });
  return {controller,views,handlers,partitions, event(bar){return{sender:bar.webContents,senderFrame:bar.webContents.mainFrame};}};
}
test("portal isolates remote content, authorizes only its local controls and cleans up", async () => {
  const f=fixture();const result=f.controller.open();assert.equal(f.controller.open(),result);
  const [remote,bar]=f.views;
  assert.equal(remote.options.webPreferences.preload,undefined);
  assert.equal(remote.options.webPreferences.nodeIntegration,false);
  assert.equal(remote.options.webPreferences.sandbox,true);
  assert.equal(f.partitions[0].permissionCheck(),false);
  assert.equal(f.partitions[0].name.startsWith('persist:'),false);
  const action=f.handlers.get('omat-portal:action');
  await assert.rejects(action(f.event(remote),'key','x'),/Lokale Anmeldung/);
  await action(f.event(bar),'key','q');assert.equal(remote.webContents.text,'q');
  await action(f.event(bar),'keyboard',true);assert.equal(remote.bounds.height,300);
  await action(f.event(bar),'check');assert.equal((await result).connectivity,'full');
  assert.equal(remote.webContents.destroyed,true);assert.equal(bar.webContents.destroyed,true);
  assert.equal(f.partitions[0].cleared,true);assert.equal(f.handlers.size,0);
});
test("late portal check cannot close a newly opened portal", async () => {
  let finish;const f=fixture(()=>new Promise(resolve=>{finish=resolve;}));
  const first=f.controller.open();const action=f.handlers.get('omat-portal:action');
  const checking=action(f.event(f.views[1]),'check');
  await action(f.event(f.views[1]),'close');assert.equal(await first,null);
  const next=f.controller.open();finish({connectivity:'full'});await checking;
  assert.equal(f.views[3].webContents.destroyed,false);
  assert.equal(f.handlers.size,1);f.controller.dispose();assert.equal(await next,null);
});
