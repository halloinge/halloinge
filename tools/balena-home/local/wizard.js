// The device uses its React route. Only the phone serves this page.
const $ = id => document.getElementById(id);
let view, client, hasProfile;
const notice = text => {
  $('notice').textContent = text || '';
  $('notice').hidden = !text;
};
function show(id, step = '') {
  view = id;
  document.querySelectorAll('section').forEach(section => { section.hidden = section.id !== id; });
  $('step').textContent = step;
  notice();
  const heading = $(id).querySelector('h1');
  heading.tabIndex = -1;
  heading.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}
function listen(id, handler, type = 'click') {
  $(id).addEventListener(type, async event => {
    event.preventDefault();
    const button = event.submitter || event.currentTarget;
    if (button.disabled) return;
    button.disabled = true;
    notice();
    try { await handler(); } catch (error) { notice(error.message); }
    finally { button.disabled = false; }
  });
}
async function call(action, input = {}) {
  let res;
  try {
    res = await fetch('/local-setup/' + action, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Omat-Setup': '1' },
      cache: 'no-store', signal: AbortSignal.timeout(action === 'finish' ? 120000 : 8000),
      body: JSON.stringify(input),
    });
  } catch { throw Error('Verbindung unterbrochen. Prüfe dein WLAN und versuche es erneut.'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if ([403, 410].includes(res.status)) show('expired');
    throw Error(data.error || 'Omat ist noch nicht bereit. Versuche es gleich erneut.');
  }
  return data;
}

function account() {
  if (hasProfile) {
    $('accountHint').textContent = 'Dein Profil ist schon auf dem Gerät. Lege nur noch den Zugang für die Begleit-App an.';
    $('next').textContent = 'Konto anlegen';
  }
  show('account', 'Konto');
}
listen('edit', account);
listen('owner', () => hasProfile ? finish() : show('person', 'Profil'), 'submit');
async function finish() {
  show('saving');
  try {
    await call('finish', { client, ...Object.fromEntries(new FormData($('owner'))),
      ...(!hasProfile && Object.fromEntries(new FormData($('profile')))) });
    $('owner').reset();
    $('profile').reset();
    show('success');
  } catch (error) {
    if (view !== 'expired') account();
    throw error;
  }
}
listen('profile', finish, 'submit');
for (const id of ['open', 'login']) listen(id, () => location.replace('/'));
document.querySelector('.cancel').onclick = async () => {
  $('owner').reset();
  $('profile').reset();
  show('expired');
  await call('leave', { client }).catch(() => {});
};
async function phone() {
  const invite = location.hash.slice(1);
  history.replaceState(null, '', location.pathname);
  if (!/^[\w-]{43}$/.test(invite)) return show('expired');
  const reply = await call('scan', { invite });
  client = reply.client;
  hasProfile = reply.hasProfile;
  $('number').textContent = reply.number;
  show('compare');
  while (view === 'compare') {
    await new Promise(resolve => setTimeout(resolve, 1200));
    if ((await call('poll', { client })).approved) return account();
  }
}
void phone().catch(err => { show('expired'); notice(err.message); });
