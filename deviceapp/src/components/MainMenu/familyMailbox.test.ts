import assert from 'node:assert/strict';
import test from 'node:test';
import { textPages, markMailboxOpened, loadDeviceMailbox } from './familyMailbox';
import type { DeviceCredential } from '@/lib/devicePairing';

const credential = { deviceApiKey: 'avmk_test' } as DeviceCredential;
test('long messages remain readable in bounded pages without losing words', () => {
  const text = Array.from({ length: 160 }, (_, index) => `Wort${index}`).join(' ');
  const pages = textPages(text);
  assert.equal(pages.join(' '), text);
  assert.ok(pages.every(page => page.length <= 280));
  assert.deepEqual(textPages('  Hallo Oma  '), ['Hallo Oma']);
  assert.deepEqual(textPages(''), []);
});
test('opening uses the paired device key, never a client-selected patient', async () => {
  const original = globalThis.fetch;
  const requests: Array<{ url: string; init?: RequestInit }> = [];
  globalThis.fetch = (async (url, init) => { requests.push({ url: String(url), init }); return new Response(null, { status: 204 }); }) as typeof fetch;
  try {
    assert.equal(await markMailboxOpened(credential, { id: '65a63cfdc48687aa35b8a981', kind: 'media', src: '', title: '', alt: '', contentType: 'audio/mp4' }), true);
    assert.equal(requests.length, 1);
    assert.equal(requests[0].url, '/api/device-pairing/mailbox/media/65a63cfdc48687aa35b8a981/opened');
    assert.deepEqual(requests[0].init?.headers, { 'x-device-key': 'avmk_test' });
    assert.equal(await markMailboxOpened(credential, { id: 'built-in-1', src: '', title: '', alt: '', contentType: 'image/jpeg' }), false);
    assert.equal(requests.length, 1);
  } finally { globalThis.fetch = original; }
});
test('prefetching a mailbox does not acknowledge messages', async () => {
  const original = globalThis.fetch;
  const requests: string[] = [];
  globalThis.fetch = (async url => { requests.push(String(url)); return Response.json({ results: [{ id: '65a63cfdc48687aa35b8a981', kind: 'text', text: 'Hallo Oma' }] }); }) as typeof fetch;
  try {
    const messages = await loadDeviceMailbox(credential, new AbortController().signal);
    assert.equal(messages[0].text, 'Hallo Oma');
    assert.deepEqual(requests, ['/api/device-pairing/mailbox']);
  } finally { globalThis.fetch = original; }
});


test('refresh keeps existing media URLs so a playing message is not restarted', async () => {
  const original = globalThis.fetch;
  const requests: string[] = [];
  globalThis.fetch = (async url => {
    requests.push(String(url));
    return Response.json({ results: [{ id: '65a63cfdc48687aa35b8a981', kind: 'media', contentType: 'audio/mp4', description: 'Neue Beschreibung', openedAt: '2026-09-06T12:00:00Z' }] });
  }) as typeof fetch;
  try {
    const messages = await loadDeviceMailbox(credential, new AbortController().signal, [{ id: '65a63cfdc48687aa35b8a981', kind: 'media', src: 'blob:existing', contentType: 'audio/mp4', title: 'Alt', alt: 'Alt' }]);
    assert.equal(messages[0].src, 'blob:existing');
    assert.equal(messages[0].description, 'Neue Beschreibung');
    assert.equal(messages[0].openedAt, '2026-09-06T12:00:00Z');
    assert.equal(requests.length, 1);
  } finally { globalThis.fetch = original; }
});

test('the newspaper uses loaded photos only, has no read receipts, and does not displace a selected album card', async () => {
  const original = globalThis.fetch;
  const id = '65a63cfdc48687aa35b8a981';
  const fetches: string[] = [];
  globalThis.fetch = (async url => {
    fetches.push(String(url));
    return Response.json({
      paper: { pages: [{ headline: 'Sonntag', text: 'Das erste Tor!', photoId: id }, { headline: 'Urlaub', text: 'Viele Grüße!', photoId: 'https://other.invalid/photo' }] },
      results: [{ id, kind: 'media', contentType: 'image/png', description: 'Fußball' }],
    });
  }) as typeof fetch;
  try {
    const signal = new AbortController().signal;
    const posts = await loadDeviceMailbox(credential, signal, [{ id, kind: 'media', src: 'blob:existing', contentType: 'image/png', title: 'Foto', alt: 'Foto' }]);
    assert.deepEqual(posts.map(p => p.title), ['Sonntag', 'Urlaub', 'Fußball']);
    assert.deepEqual(posts[0].paper, { page: 1, total: 2, photo: { src: 'blob:existing', alt: 'Fußball' } });
    assert.equal(posts[1].paper?.photo, undefined);
    assert.equal(await markMailboxOpened(credential, posts[0]), false);
    const card = await loadDeviceMailbox(credential, signal, posts, { id, kind: 'media' });
    assert.deepEqual(card.map(p => p.title), ['Fußball']);
    assert.deepEqual(fetches, ['/api/device-pairing/mailbox', '/api/device-pairing/mailbox']);
  } finally { globalThis.fetch = original; }
});

test('video greetings use a local contact photo and their own protected download, never shared album URLs', async () => {
  const original = globalThis.fetch;
  const id = '65a63cfdc48687aa35b8a981';
  const fetches: string[] = [];
  const poster = 'data:image/jpeg;base64,YQ==';
  globalThis.fetch = (async url => {
    fetches.push(String(url));
    if (String(url).endsWith('/mailbox')) return Response.json({ results: [
      { kind: 'greeting', id, senderName: 'Lea', poster, contentType: 'video/webm' },
      { kind: 'greeting', id, senderName: 'Lea', poster: 'https://other.invalid/image', contentType: 'video/mp4' },
    ] });
    return new Response('video', { headers: { 'content-type': 'video/webm' } });
  }) as typeof fetch;
  try {
    const signal = new AbortController().signal;
    const entries = await loadDeviceMailbox(credential, signal);
    assert.equal(entries.length, 1);
    assert.equal(entries[0].greetingPoster, poster);
    assert.equal(entries[0].title, 'Videogruß von Lea');
    assert.equal(await markMailboxOpened(credential, entries[0]), false);
    assert.equal((await loadDeviceMailbox(credential, signal, entries))[0].src, entries[0].src);
    assert.deepEqual(fetches, ['/api/device-pairing/mailbox', '/api/device-pairing/video-greetings/' + id, '/api/device-pairing/mailbox']);
    URL.revokeObjectURL(entries[0].src);
  } finally { globalThis.fetch = original; }
});

test('data saver defers large and unknown items on SIM, then reuses small media on Wi-Fi', async () => {
  const originalFetch = globalThis.fetch;
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  let type = 'cellular';
  Object.defineProperty(globalThis, 'window', {
    configurable: true, value: { AvatarMediKiAndroid: {
      getDeviceDiagnostics: () => JSON.stringify({ network: { type, online: true } }),
    } },
  });
  const small = '1'.repeat(24), large = '2'.repeat(24), unknown = '3'.repeat(24);
  const transfers: string[] = [];
  const urls = new Set<string>();
  globalThis.fetch = async url => {
    if (String(url).endsWith('/mailbox')) return Response.json({
      dataSaver: true, results: [
        { kind: 'media', id: small, contentType: 'image/png', size: 128 },
        { kind: 'media', id: large, contentType: 'image/png', size: 2097152 },
        { kind: 'media', id: unknown, contentType: 'image/png' },
      ],
    });
    transfers.push(String(url).split('/').pop()!);
    return new Response('image', { headers: { 'content-type': 'image/png' } });
  };
  try {
    const signal = new AbortController().signal;
    const mobile = await loadDeviceMailbox(credential, signal);
    mobile.forEach(item => urls.add(item.src));
    assert.deepEqual(mobile.map(item => item.id), [small]);
    await assert.rejects(loadDeviceMailbox(credential, signal, [], { kind: 'media', id: large }), /waiting-for-wifi/);
    assert.deepEqual(transfers, [small]);
    type = 'wifi';
    const wifi = await loadDeviceMailbox(credential, signal, mobile);
    wifi.forEach(item => urls.add(item.src));
    assert.deepEqual(wifi.map(item => item.id), [small, large, unknown]);
    assert.deepEqual(transfers, [small, large, unknown]);
    assert.equal(wifi[0].src, mobile[0].src);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow);
    else Reflect.deleteProperty(globalThis, 'window');
    urls.forEach(url => URL.revokeObjectURL(url));
  }
});
