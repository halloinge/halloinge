// The two Unix sockets are routed independently by the gateway. Only the
// loopback listener may invite, approve, reject or collect a device credential.
import { createHash, randomBytes, randomInt, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';

export function createSetup({ origin, kiosk, connectHost, connection, file, apiBase, restart, setupToken, profile }) {
  if (connectHost && origin !== 'https://' + connectHost) throw Error('Inconsistent Connect origin');
  function ready() {
    if (!connectHost) return true;
    try {
      const status = JSON.parse(readFileSync('/run/connect/ready', 'utf8'));
      const age = Date.now() - status.time * 1000;
      return status.host === connectHost && age >= 0 && age < 30000;
    } catch { return false; }
  }
  const state = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
  const token = () => randomBytes(32).toString('base64url');
  const digest = value => createHash('sha256').update(value).digest('hex');
  // Earlier device-first installations always had a PIN, even after pairing.
  const localProfileExists = () => !!state.completed && (state.localProfile === true || !!state.pin);
  const needsAccount = () => localProfileExists() && !state.ownerId;
  let invitation;
  let maintenance;
  let nextLogin = 0;
  let busy = false;

  function save(next) {
    writeFileSync(file + '.tmp', JSON.stringify(next), { mode: 0o600, flush: true });
    renameSync(file + '.tmp', file);
    for (const key of Object.keys(state)) delete state[key];
    Object.assign(state, next);
  }
  function reject(status, message) {
    throw Object.assign(new Error(message), { status });
  }
  async function api(path, body, headers = {}, method = body ? 'POST' : 'GET') {
    const response = await fetch(apiBase + path, {
      method, signal: AbortSignal.timeout(20000), redirect: 'error',
      headers: { origin, 'content-type': 'application/json', 'x-forwarded-proto': 'https', ...headers },
      body: body && JSON.stringify(body),
    });
    if (!response.ok || response.status === 202) {
      await response.body?.cancel();
      if (response.status === 429) reject(429, 'Bitte warte eine Minute und versuche es erneut.');
      if (path === 'auth/sign-in/email') reject(401, 'Prüfe deine E-Mail-Adresse und dein Passwort.');
      if (path === 'auth/sign-up/email') reject(400, 'Prüfe deine E-Mail-Adresse und das Passwort mit mindestens 12 Zeichen.');
      reject(503, 'Die Einrichtung wurde unterbrochen. Versuche es mit denselben Angaben erneut.');
    }
    return { data: response.status === 204 ? {} : await response.json(), cookies: response.headers.getSetCookie() };
  }
  async function setupOpen() {
    if (state.completed) return false;
    return Boolean(state.pending || state.email || (await api('session/config')).data.setup);
  }

  // No sign-up, synthetic user, email address or session for a local profile.
  async function localProfile({ firstName, lastName, pin }) {
    if (state.email || !await setupOpen()) reject(409, 'Die Einrichtung wurde bereits begonnen.');
    if (typeof firstName !== 'string' || !firstName.trim() || firstName.length > 60 ||
        typeof lastName !== 'string' || lastName.length > 60) reject(400, 'Bitte gib einen Vornamen ein.');
    if (state.pending && state.pin) verifyPin(pin);
    else if (pin !== undefined) reject(400, 'Lade die Seite neu. Eine PIN kannst du später in den Einstellungen festlegen.');
    const service = await profile();
    if (!state.pending) {
      save({ hardware: 'avatarmediki-' + randomUUID(), pending: service.newProfile() });
    }
    const { pending, hardware } = state;
    await service.provision(pending, hardware, firstName.trim(), lastName.trim());
    save({ completed: true, localProfile: true, hardware, organization: pending.organization, pin: state.pin, credential: {
      deviceId: pending.deviceId, deviceApiKey: pending.deviceApiKey, pairedAt: new Date().toISOString(),
    } });
    invitation = undefined;
    setupToken = undefined;
    delete process.env.BETTER_AUTH_SETUP_TOKEN;
    return { done: true };
  }

  function verifyPin(pin) {
    if (Date.now() < (state.pin.retryAt || 0)) reject(429, 'Bitte warte einen Moment und versuche es erneut.');
    if (typeof pin !== 'string' || !/^\d{6}$/.test(pin) ||
        !timingSafeEqual(scryptSync(pin, state.pin.salt, 32), Buffer.from(state.pin.hash, 'hex'))) {
      const failures = (state.pin.failures || 0) + 1;
      const retryAt = Date.now() + Math.min(300000, 1000 * 2 ** failures);
      save({ ...state, pin: { ...state.pin, failures, retryAt } });
      reject(401, 'Die Geräte-PIN stimmt nicht. Bitte versuche es erneut.');
    }
  }

  function grantPinAccess(pin) {
    const access = token();
    save({ ...state, localProfile: true, pin, access: { hash: digest(access), until: Date.now() + 300000 } });
    return access;
  }

  // Only the first owner can continue a partially completed installation.
  // Persist each completed operation, never the owner's password or session.
  async function register(input, response) {
    const email = String(input.email || '').trim().toLowerCase();
    const password = input.password;
    const name = String(input.name || '').trim();
    const firstName = String(input.firstName || '').trim();
    const lastName = String(input.lastName || '').trim();
    if (!name || name.length > 80 || (!needsAccount() && (!firstName || !lastName)) || firstName.length > 60 || lastName.length > 60 || !email || email.length > 254 ||
        typeof password !== 'string' || password.length < 12 || password.length > 128) {
      reject(400, 'Fülle alle Felder aus. Das Passwort braucht mindestens 12 Zeichen.');
    }
    if (state.email && state.email !== email) reject(403, 'Verwende das zuerst angelegte Konto.');
    const signup = async code => {
      const result = await api('auth/sign-up/email', { name, email, password }, { 'x-registration-code': code });
      if (result.cookies.length) await api('auth/sign-out', {}, { cookie: result.cookies.map(c => c.split(';')[0]).join('; ') }).catch(() => {});
    };
    if (needsAccount()) {
      await (await profile()).enroll(state.organization, email, signup);
    } else if ((await api('session/config')).data.setup) {
      await signup(setupToken);
      save({ email, hardware: 'avatarmediki-' + randomUUID() });
    }
    if (!state.email && !needsAccount()) reject(409, 'Dieses Gerät ist schon eingerichtet.');
    const login = await api('auth/sign-in/email', { email, password });
    const cookie = login.cookies.map(c => c.split(';')[0]).join('; ');
    const { data: session } = await api('session', {}, { cookie, 'x-companion': 'web' });
    if (!session.token || session.user.email.toLowerCase() !== email) reject(401, 'Bitte melde dich erneut an.');
    if (needsAccount()) {
      await (await profile()).attach(state.organization, login.data.user.id);
      save({ completed: true, localProfile: true, pin: state.pin, ownerId: login.data.user.id });
      invitation = undefined;
      response.setHeader('Set-Cookie', login.cookies);
      return { done: true };
    }
    const auth = { cookie, authorization: 'Bearer ' + session.token };
    if (!state.organization) {
      const { data } = await api('organizations', { kind: 'private' }, auth);
      save({ ...state, organization: data.id });
    }
    if (!state.patient) {
      const { data } = await api('users', {
        organization: state.organization, category: 'patient', role: 'patient', timezone: 'Europe/Berlin',
        meta: { firstName, lastName },
      }, auth);
      save({ ...state, patient: data.id });
    }
    if (!state.device) {
      const { data: pair } = await api('devices/pair', { deviceId: state.hardware, name: connectHost ? 'Omat Connect' : 'Omat Lokal' }, { origin: kiosk });
      const path = 'devices/pair/' + pair.pairingId;
      const secret = { pairingSecret: pair.pairingSecret };
      await api(path + '/claim', { ...secret, organization: state.organization }, auth);
      const { data: device } = await api(path + '/exchange', secret, { origin: kiosk });
      if (!device.deviceApiKey || !device.deviceId) reject(503, 'Die Geräteverbindung fehlt noch. Versuche es erneut.');
      save({ ...state, device });
    }
    await api('devices/' + state.device.deviceId, { patient: state.patient }, auth, 'PATCH');
    const { data: scope } = await api('devices/session', undefined, { 'x-device-key': state.device.deviceApiKey });
    if (scope.organization !== state.organization || scope.patient !== state.patient) reject(503, 'Das Profil konnte nicht verbunden werden.');
    save({ completed: true, ownerId: login.data.user.id, hardware: state.hardware, credential: {
      deviceId: state.device.deviceId, deviceApiKey: state.device.deviceApiKey, pairedAt: new Date().toISOString(),
    } });
    invitation = undefined;
    setupToken = undefined;
    delete process.env.BETTER_AUTH_SETUP_TOKEN;
    response.setHeader('Set-Cookie', login.cookies);
    return { done: true };
  }

  async function action(local, path, input, response) {
    if (invitation && invitation.until <= Date.now() && !busy) invitation = undefined;
    const locked = state.completed && state.pin && !(state.access?.until > Date.now() &&
      typeof input.access === 'string' && state.access.hash === digest(input.access));
    if (local && path === 'settings') return {
      ...(connection?.settings() || { base: connectHost || 'local', origin, standard: '', fixed: true }),
      canUnlock: !!(state.ownerId || localProfileExists()) && !!state.completed && !state.credential, ready: ready(),
      ...(localProfileExists() && { localProfile: true, needsAccount: needsAccount() }),
      ...(state.pin && { pin: true, locked: !!locked }),
      ...(state.pending && { pending: true }),
    };
    if (local && localProfileExists() && !state.credential && (path === 'setpin' || path === 'removepin')) {
      if (busy || invitation?.client) reject(409, 'Beende zuerst die laufende Kopplung.');
      if (path === 'setpin') {
        if (state.pin) reject(409, 'Die Geräte-PIN ist bereits aktiv.');
        if (typeof input.pin !== 'string' || !/^\d{6}$/.test(input.pin)) reject(400, 'Die Geräte-PIN braucht sechs Ziffern.');
        const salt = token();
        const access = grantPinAccess({ salt, hash: scryptSync(input.pin, salt, 32).toString('hex') });
        maintenance = undefined;
        invitation = undefined;
        return { access };
      }
      if (!state.pin) reject(409, 'Es ist keine Geräte-PIN eingerichtet.');
      verifyPin(input.pin);
      save({ ...state, localProfile: true, pin: undefined, access: undefined });
      maintenance = undefined;
      return { done: true };
    }
    // A device-first profile uses optional local protection. Phone-first
    // installations still require the original owner. Never copy account cookies.
    if (local && localProfileExists() && !state.credential && path === 'unlock') {
      let access;
      if (state.pin) {
        verifyPin(input.pin);
        access = grantPinAccess({ salt: state.pin.salt, hash: state.pin.hash });
      }
      maintenance = { ticket: token(), until: Date.now() + 60000 };
      return { ticket: maintenance.ticket, access };
    }
    if (local && state.completed && state.ownerId && !state.credential && path === 'unlock') {
      if (Date.now() < nextLogin) reject(429, 'Bitte warte einen Moment und versuche es erneut.');
      nextLogin = Date.now() + 3000;
      const { email, password } = input;
      if (typeof email !== 'string' || typeof password !== 'string') reject(400, 'Bitte gib deine Anmeldedaten ein.');
      const login = await api('auth/sign-in/email', { email: email.trim().toLowerCase(), password });
      if (!login.data.user?.id || !login.cookies.length) reject(403, 'Öffne den Wartungsmodus über die Begleit-App.');
      const cookie = login.cookies.map(c => c.split(';')[0]).join('; ');
      await api('auth/sign-out', {}, { cookie });
      if (login.data.user?.id !== state.ownerId) reject(403, 'Verwende das Konto der Ersteinrichtung.');
      maintenance = { ticket: token(), until: Date.now() + 60000 };
      return { ticket: maintenance.ticket };
    }
    if (local && path === 'redeem' && maintenance && maintenance.until > Date.now() &&
        maintenance.ticket === input.ticket) {
      maintenance = undefined;
      return { granted: true };
    }
    if (local && locked && ['configure', 'invite', 'approve'].includes(path)) {
      reject(403, 'Öffne die Einstellungen erneut mit der Geräte-PIN.');
    }
    if (local && connection && path === 'configure') {
      if (busy || invitation?.client || state.credential || state.pending) reject(409, 'Beende zuerst die laufende Kopplung.');
      busy = true;
      invitation = undefined;
      try {
        const result = await connection.configure(input);
        if (restart) response.once('finish', () => setTimeout(restart, 150));
        else busy = false;
        return result;
      } catch (error) {
        busy = false;
        reject(400, error.code || error instanceof SyntaxError ? 'Die Verbindung konnte nicht gespeichert werden.' : error.message);
      }
    }
    if (local && path === 'status') {
      if (busy) return { phase: 'saving' };
      if (state.credential) return { phase: 'collect', hardware: state.hardware, credential: state.credential };
      if (state.completed && (!invitation || (locked && !invitation.approved))) return { phase: 'done' };
      if (!state.completed && !await setupOpen()) return { phase: 'done' };
      if (invitation?.client) return { phase: invitation.approved ? 'approved' : 'compare', number: invitation.number, request: invitation.request };
      if (!ready()) return { phase: 'start', connecting: true };
      return { phase: 'start', invite: invitation?.invite, until: invitation?.until };
    }
    if (busy) reject(409, 'Omat speichert gerade. Bitte kurz warten.');
    if (local && path === 'saved' && state.credential && input.deviceId === state.credential.deviceId) {
      save({ ...state, credential: undefined, hardware: undefined });
      return { done: true };
    }
    if (state.completed && !needsAccount()) reject(410, 'Inge ist eingerichtet. Du kannst dich jetzt anmelden.');
    if (local && !state.completed && path === 'profile') {
      if (invitation?.client || (connection && connection.settings().base !== 'local')) {
        reject(409, 'Wähle zuerst den lokalen Betrieb.');
      }
      busy = true;
      try { return await localProfile(input); } finally { busy = false; }
    }
    if (local && path === 'cancel') {
      invitation = undefined;
      return {};
    }
    if (local && path === 'invite') {
      if (connection && !connection.settings().base) reject(409, 'Wähle zuerst die Verbindung.');
      if (!ready()) return { connecting: true };
      if (state.credential || state.pending || (!needsAccount() && !await setupOpen())) reject(410, 'Inge ist schon eingerichtet.');
      invitation = { invite: token(), until: Date.now() + 180000 };
      return invitation;
    }
    if (!local && path === 'scan' && invitation?.invite && input.invite === invitation.invite) {
      invitation = { client: token(), request: token(), number: String(randomInt(100000, 1000000)), until: Date.now() + 120000 };
      return { client: invitation.client, number: invitation.number, hasProfile: needsAccount() };
    }
    if (local && path === 'approve' && invitation?.request && input.request === invitation.request && !invitation.approved) {
      invitation.approved = true;
      invitation.until = Date.now() + 900000;
      return {};
    }
    const matches = invitation?.client && input.client === invitation.client;
    if (!local && path === 'leave' && matches) {
      invitation = undefined;
      return {};
    }
    if (!local && path === 'poll' && matches) return { approved: !!invitation.approved };
    if (!local && path === 'finish' && matches && invitation.approved) {
      busy = true;
      try {
        return await register(input, response);
      } finally { busy = false; }
    }
    reject(403, 'Diese Verbindung ist nicht mehr gültig. Starte die Kopplung am Gerät neu.');
  }

  return local => async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'application/json');
    try {
      if (!local && req.method === 'GET') {
        if (req.url === '/.well-known/omat-connect') {
          res.setHeader('Content-Type', 'text/plain');
          return res.end('omat-ready');
        }
        if (req.url === '/local-setup/access') {
          res.statusCode = state.completed && !needsAccount() ? 204 : 403;
          return res.end();
        }
      }
      if (req.method !== 'POST' || req.headers.origin !== (local ? kiosk : origin) ||
          req.headers['x-omat-setup'] !== '1' || !/^\/local-setup\/[a-z]+$/.test(req.url)) reject(403, 'Anfrage abgelehnt.');
      let raw = '';
      for await (const chunk of req.setEncoding('utf8')) {
        raw += chunk;
        if (raw.length > 4096) reject(413, 'Bitte kürze die Eingabe.');
      }
      const result = await action(local, req.url.split('/').pop(), JSON.parse(raw), res);
      res.end(JSON.stringify(result));
    } catch (error) {
      res.statusCode = error.status || 503;
      res.end(JSON.stringify({ error: error.status ? error.message : 'Omat startet noch. Bitte versuche es gleich erneut.' }));
    }
  };
}

export async function startLocalSetup() {
  const handler = createSetup({
    origin: process.env.BETTER_AUTH_URL, kiosk: process.env.SELF_HOST_DEVICE_URL,
    connectHost: process.env.OMAT_CONNECT_HOST,
    connection: process.env.OMAT_UNIVERSAL === '1' ? await import('./connection.mjs') : null,
    file: '/var/lib/omat/onboarding.json', apiBase: 'http://127.0.0.1:3000/v1/',
    setupToken: process.env.BETTER_AUTH_SETUP_TOKEN, restart: () => process.exit(75),
    profile: () => import('./src/devices/homeProfile.ts'),
  });
  for (const local of [false, true]) {
    const socket = '/run/enrol/' + (local ? 'kiosk' : 'phone') + '.sock';
    rmSync(socket, { force: true });
    createServer(handler(local)).listen(socket);
  }
}
