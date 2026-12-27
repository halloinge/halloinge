/* global __dirname */
const path = require('node:path');

function keyboardBounds(display, geometry) {
  // Native X11 coordinates are physical pixels; Electron bounds are DIPs.
  const scale = display.scaleFactor || 1;
  const bottom = display.bounds.y + display.bounds.height;
  const top = geometry?.visible ? Math.round(geometry.top / scale) : bottom;
  return { ...display.bounds, height: Math.max(1, Math.min(display.bounds.height, top - display.bounds.y)) };
}

function createKeyboardViewport({ window, screen, contents, getGeometry }) {
  let applying = false;
  const fit = () => {
    if (applying || window.isDestroyed()) return;
    applying = true;
    try {
      const display = screen.getDisplayMatching(window.getBounds());
      const bounds = keyboardBounds(display, getGeometry());
      const previous = window.getBounds();
      if (Object.keys(bounds).some(key => previous[key] !== bounds[key])) window.setBounds(bounds);
      // Native guests get their normal layout from the host ResizeObserver.
      // Clamp immediately as well, so even a slow renderer cannot cover the dock.
      for (const view of window.contentView.children) {
        if (view.webContents === window.webContents) continue;
        const rect = view.getBounds();
        if (rect.y + rect.height > bounds.height) view.setBounds({ ...rect, height: Math.max(0, bounds.height - rect.y) });
      }
      for (const wc of contents()) {
        if (!wc.isDestroyed()) wc.send('omat-keyboard:viewport');
      }
    } finally { applying = false; }
  };
  screen.on('display-metrics-changed', fit);
  window.on('resize', fit);
  const dispose = () => { screen.off('display-metrics-changed', fit); window.off('resize', fit); };
  window.once('closed', dispose);
  fit();
  return { fit, dispose };
}

function registerKeyboardPreload(app) {
  const registered = new WeakSet();
  const register = ses => {
    if (registered.has(ses)) return;
    registered.add(ses);
    ses.registerPreloadScript({ type: 'frame', filePath: path.join(__dirname, 'keyboardPreload.cjs') });
  };
  app.on('session-created', register);
  app.on('web-contents-created', (_event, contents) => register(contents.session));
}
module.exports = { keyboardBounds, createKeyboardViewport, registerKeyboardPreload };
