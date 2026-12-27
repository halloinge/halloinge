// Keep aligned with src/lib/newsArticleUrl.ts and the built-in companion sources.
const NEWS_HOSTS = new Set(['tagesschau.de', 'www.tagesschau.de', 'deutschlandfunk.de', 'www.deutschlandfunk.de', 'nachrichtenleicht.de', 'www.nachrichtenleicht.de', 'mdr.de', 'www.mdr.de', 'br.de', 'www.br.de']);
function isNewsUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password && !url.port && NEWS_HOSTS.has(url.hostname);
  } catch { return false; }
}

function createNewsReader({ window, WebContentsView, ipcMain, assertTrustedRenderer, boundedRectangle, beforeInput, raiseOverlay }) {
  let view = null;
  let target = null;
  const configuredSessions = new WeakSet();
  let state = { phase: 'idle', message: 'Webseite wird geladen …' };
  const update = (phase, message) => {
    state = { phase, message };
    if (!window.isDestroyed()) window.webContents.send('news-reader:state', state);
    if (phase === 'error') view?.setVisible(false);
  };
  const hide = () => view?.setVisible(false);
  const close = () => {
    const previous = view;
    view = null;
    target = null;
    if (previous) {
      if (!window.isDestroyed()) window.contentView.removeChildView(previous);
      if (!previous.webContents.isDestroyed()) previous.webContents.close();
    }
  };
  const ensureView = () => {
    if (view) return view;
    const guest = new WebContentsView({ webPreferences: {
      sandbox: true, contextIsolation: true, nodeIntegration: false,
      partition: 'omat-news-reader',
    } });
    view = guest;
    guest.setVisible(false);
    window.contentView.addChildView(guest);
    const contents = guest.webContents;
    const report = (phase, message) => { if (view === guest) update(phase, message); };
    const guard = (event, url) => { if (!isNewsUrl(url)) event.preventDefault(); };
    contents.on('will-navigate', guard);
    contents.on('will-redirect', guard);
    contents.on('will-frame-navigate', event => { if (event.isMainFrame) guard(event, event.url); });
    contents.setWindowOpenHandler(({ url }) => {
      if (isNewsUrl(url)) void contents.loadURL(url).catch(() => report('error', 'Die Webseite konnte nicht geladen werden.'));
      return { action: 'deny' };
    });
    contents.on('before-input-event', (event, input) => {
      if (input.type === 'keyDown' && input.key === 'Escape') {
        event.preventDefault();
        if (!input.isAutoRepeat) window.webContents.send('news-reader:back');
        window.webContents.focus();
      } else beforeInput(event, input);
    });
    contents.session.setPermissionRequestHandler((_sender, _permission, callback) => callback(false));
    contents.session.setPermissionCheckHandler(() => false);
    if (!configuredSessions.has(contents.session)) {
      configuredSessions.add(contents.session);
      contents.session.on('will-download', event => event.preventDefault());
    }
    contents.on('did-start-loading', () => report('loading', 'Webseite wird geladen …'));
    contents.on('did-finish-load', () => report('ready', 'Originalartikel'));
    contents.on('did-fail-load', (_event, code, _description, _url, mainFrame) => {
      if (mainFrame && code !== -3) report('error', 'Die Webseite konnte nicht geladen werden. Bitte erneut versuchen.');
    });
    contents.on('render-process-gone', () => report('error', 'Die Webseite wurde beendet. Bitte erneut versuchen.'));
    return guest;
  };
  const handlers = {
    hide, close,
    show: input => {
      if (!isNewsUrl(input?.url)) throw new Error('Diese Nachrichtenquelle wird nicht unterstützt.');
      const bounds = boundedRectangle(input.bounds);
      if (!bounds || bounds.width < 1 || bounds.height < 1) { hide(); return state; }
      const guest = ensureView();
      guest.setBounds(bounds);
      if (target !== input.url) {
        target = input.url;
        update('loading', 'Webseite wird geladen …');
        void guest.webContents.loadURL(target).catch(() => {
          if (view === guest) update('error', 'Die Webseite konnte nicht geladen werden. Bitte erneut versuchen.');
        });
      }
      guest.setVisible(state.phase !== 'error');
      raiseOverlay?.();
      return state;
    },
    scroll: direction => {
      if (direction !== 1 && direction !== -1) throw new Error('Ungültige Richtung.');
      // Fixed code only; neither article text nor URLs are evaluated as scripts.
      return view?.webContents.executeJavaScript(direction === 1
        ? 'window.scrollBy(0, window.innerHeight * 0.8)'
        : 'window.scrollBy(0, -window.innerHeight * 0.8)');
    },
  };
  for (const [action, handler] of Object.entries(handlers)) {
    ipcMain.handle(`news-reader:${action}`, (event, input) => {
      assertTrustedRenderer(event);
      return handler(input);
    });
  }
  return { hide, close, dispose() {
    close();
    for (const action of Object.keys(handlers)) ipcMain.removeHandler(`news-reader:${action}`);
  } };
}
module.exports = { isNewsUrl, createNewsReader };
