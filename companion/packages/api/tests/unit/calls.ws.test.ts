import { describe, expect, it, vi } from 'vitest';
import { callWebSocket } from '../../src/routes/v1/calls.ws.js';

vi.mock('../../src/routes/v1/callIdentity.js', () => ({
  authenticateCall: async (_req: unknown, message: any) => ({
    userId: message.token,
    organization: message.organization,
    patient: message.patient,
    allowsContact: message.token === 'restricted-device' ? (id: string) => id === 'permitted' : undefined,
    valid: async () => !revoked.has(message.token),
  }),
}));
const revoked = new Set<string>();

type Listener = (...args: any[]) => void;

function socket() {
  const listeners = new Map<string, Listener>();
  const messages: any[] = [];
  const closes: Array<{ code?: number; reason?: string }> = [];
  return {
    readyState: 1,
    send(data: string) {
      messages.push(JSON.parse(data));
    },
    close(code?: number, reason?: string) {
      this.readyState = 3;
      closes.push({ code, reason });
      listeners.get('close')?.();
    },
    on(event: string, listener: Listener) {
      listeners.set(event, listener);
    },
    receive(value: unknown) {
      return listeners.get('message')?.(Buffer.from(JSON.stringify(value)), false);
    },
    messages,
    closes,
  };
}

async function login(client: ReturnType<typeof socket>, token: string, organization = 'org', patient?: string) {
  callWebSocket(client, { url: '/v1/calls?userId=untrusted' } as any);
  await client.receive({ type: 'authenticate', token, organization, patient });
}

describe('call signaling WebSocket', () => {
  it('isolates organizations, patient scopes and revoked recipients', async () => {
    const caller = socket();
    const other = socket();
    const unrelated = socket();
    const device = socket();
    await login(caller, 'patient-a', 'org', 'a');
    await login(other, 'other', 'another');
    await login(unrelated, 'device.b', 'org', 'b');
    await login(device, 'device.a', 'org', 'a');
    revoked.add('device.a');
    for (const to of ['other', 'device.b', 'device.a']) {
      await caller.receive({ type: 'call', to });
      expect(caller.messages.at(-1)).toMatchObject({ type: 'unavailable', to });
    }
    expect(device.closes[0]?.code).toBe(1008);
    await caller.receive({ type: 'room-join', callId: 'room' });
    await unrelated.receive({ type: 'room-join', callId: 'room' });
    await other.receive({ type: 'room-join', callId: 'room' });
    expect(unrelated.messages.at(-1)).toMatchObject({ type: 'error' });
    expect(other.messages.at(-1)).toMatchObject({ participants: [] });
    caller.close();
    unrelated.close();
    other.close();
  });

  it('honors device contact lists in both directions and in rooms', async () => {
    const device = socket();
    const permitted = socket();
    const other = socket();
    await login(device, 'restricted-device', 'org', 'a');
    await login(permitted, 'permitted');
    await login(other, 'not-listed');
    await other.receive({ type: 'call', to: 'restricted-device' });
    expect(other.messages.at(-1)).toMatchObject({ type: 'unavailable' });
    await device.receive({ type: 'call', to: 'not-listed' });
    expect(device.messages.at(-1)).toMatchObject({ type: 'unavailable' });
    await permitted.receive({ type: 'call', to: 'restricted-device' });
    expect(device.messages.at(-1)).toMatchObject({ type: 'call', from: 'permitted' });
    await device.receive({ type: 'room-join', callId: 'private' });
    await other.receive({ type: 'room-join', callId: 'private' });
    expect(other.messages.at(-1)).toMatchObject({ type: 'error' });
    for (const client of [device, permitted, other]) client.close();
  });

  it('relays a call only to its intended recipient and assigns the sender', async () => {
    const caller = socket();
    const recipient = socket();
    await login(caller, 'caller');
    await login(recipient, 'recipient');

    await caller.receive({ type: 'call', to: 'recipient', callId: 'call-1', name: 'Alex' });

    expect(caller.messages).toEqual([{ type: 'ready', userId: 'caller' }]);
    expect(recipient.messages).toEqual([
      { type: 'ready', userId: 'recipient' },
      { type: 'call', to: 'recipient', callId: 'call-1', name: 'Alex', from: 'caller' },
    ]);
    caller.close();
    recipient.close();
  });

  it('reports an unavailable recipient to the caller', async () => {
    const caller = socket();
    await login(caller, 'caller-two');

    await caller.receive({ type: 'call', to: 'offline-user', callId: 'call-2' });

    expect(caller.messages).toContainEqual({
      type: 'unavailable',
      from: 'offline-user',
      to: 'offline-user',
      callId: 'call-2',
    });
    caller.close();
  });

  it('keeps multiple tabs for the same user connected', async () => {
    const firstTab = socket();
    const secondTab = socket();
    await login(firstTab, 'multi-tab-user');
    await login(secondTab, 'multi-tab-user');

    expect(firstTab.closes).toEqual([]);
    expect(secondTab.closes).toEqual([]);
    expect(firstTab.messages).toEqual([{ type: 'ready', userId: 'multi-tab-user' }]);
    expect(secondTab.messages).toEqual([{ type: 'ready', userId: 'multi-tab-user' }]);
    firstTab.close();
    secondTab.close();
  });

  it('delivers an incoming call to only the newest tab', async () => {
    const caller = socket();
    const firstRecipientTab = socket();
    const secondRecipientTab = socket();
    await login(caller, 'single-video-caller');
    await login(firstRecipientTab, 'single-video-recipient');
    await login(secondRecipientTab, 'single-video-recipient');

    await caller.receive({
      type: 'call',
      to: 'single-video-recipient',
      callId: 'single-video-call',
      name: 'Alex',
    });

    expect(firstRecipientTab.messages).toEqual([{ type: 'ready', userId: 'single-video-recipient' }]);
    expect(secondRecipientTab.messages).toEqual([
      { type: 'ready', userId: 'single-video-recipient' },
      {
        type: 'call',
        to: 'single-video-recipient',
        callId: 'single-video-call',
        name: 'Alex',
        from: 'single-video-caller',
      },
    ]);
    caller.close();
    firstRecipientTab.close();
    secondRecipientTab.close();
  });

  it('routes responses back to the tab that started the call', async () => {
    const callingTab = socket();
    const otherCallerTab = socket();
    const recipient = socket();
    await login(callingTab, 'affinity-caller');
    await login(otherCallerTab, 'affinity-caller');
    await login(recipient, 'affinity-recipient');

    await callingTab.receive({
      type: 'call',
      to: 'affinity-recipient',
      callId: 'affinity-call',
    });
    await recipient.receive({
      type: 'accept',
      to: 'affinity-caller',
      callId: 'affinity-call',
    });

    expect(callingTab.messages).toContainEqual({
      type: 'accept',
      to: 'affinity-caller',
      callId: 'affinity-call',
      from: 'affinity-recipient',
    });
    expect(otherCallerTab.messages).toEqual([{ type: 'ready', userId: 'affinity-caller' }]);
    callingTab.close();
    otherCallerTab.close();
    recipient.close();
  });

  it('announces conference members and removes them when they leave', async () => {
    const first = socket();
    const second = socket();
    const third = socket();
    await login(first, 'room-first');
    await login(second, 'room-second');
    await login(third, 'room-third');

    await first.receive({ type: 'room-join', callId: 'group-call', name: 'Alex' });
    await second.receive({ type: 'room-join', callId: 'group-call', name: 'Bea' });
    await third.receive({ type: 'room-join', callId: 'group-call', name: 'Chris' });

    expect(third.messages).toContainEqual({
      type: 'room-participants',
      callId: 'group-call',
      participants: [
        { id: 'room-first', name: 'Alex' },
        { id: 'room-second', name: 'Bea' },
      ],
    });
    expect(first.messages).toContainEqual({
      type: 'participant-joined',
      callId: 'group-call',
      participant: { id: 'room-third', name: 'Chris' },
    });

    await third.receive({ type: 'room-leave', callId: 'group-call' });
    expect(second.messages).toContainEqual({
      type: 'participant-left',
      callId: 'group-call',
      participant: { id: 'room-third' },
    });
    first.close();
    second.close();
    third.close();
  });
});

vi.mock('../../src/apps/programme.js', () => ({
  allowedProgramme: async (id: string, ids: { userId: string }[]) =>
    id === 'treff-test' && ids.every(peer => ['resident1', 'resident2', 'moderator'].includes(peer.userId)),
}));

it('limits scheduled meetings to opted-in sockets and never forwards direct calls between profiles', async () => {
  const a = socket(), b = socket(), c = socket(), other = socket();
  const callId = 'treff-test';
  await login(a, 'resident1', 'home', 'profile1');
  await login(b, 'resident2', 'home', 'profile2');
  await login(c, 'stranger', 'home');
  await login(other, 'resident1', 'home', 'profile1');
  await a.receive({ type: 'room-join', callId });
  await c.receive({ type: 'room-join', callId });
  expect(c.messages.at(-1)).toMatchObject({ type: 'error' });
  await other.receive({ type: 'room-join', callId });
  expect(other.messages.at(-1)).toMatchObject({ type: 'error' });
  const attempt = { type: 'offer', to: 'resident2', callId };
  await a.receive(attempt);
  expect(a.messages.at(-1)).toMatchObject({ type: 'unavailable' });
  await b.receive({ type: 'room-join', callId });
  await a.receive(attempt);
  expect(b.messages.at(-1)).toMatchObject({ type: 'offer', from: 'resident1' });
  await a.receive({ ...attempt, type: 'call' });
  expect(a.messages.at(-1)).toMatchObject({ type: 'unavailable' });
  await a.receive({ ...attempt, callId: 'private' });
  expect(a.messages.at(-1)).toMatchObject({ type: 'unavailable' });
  await b.receive({ type: 'room-leave', callId });
  await a.receive(attempt);
  expect(a.messages.at(-1)).toMatchObject({ type: 'unavailable' });
  for (const client of [a, b, c, other]) client.close();
});
