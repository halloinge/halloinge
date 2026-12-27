import { describe, expect, it } from 'vitest';
import { everydayUpdate, parseDepartures, parseProgram, settingsForCompanion } from '../../src/apps/everyday.js';

describe('Everyday settings', () => {
  it('only accepts configured station ids, bounded steps and photo references', () => {
    const plan = { title: 'Tee', steps: [{ text: 'Ziehen lassen', minutes: 3 }] };
    expect(everydayUpdate.safeParse({ recipes: [plan] }).success).toBe(true);
    for (const bad of [
      {},
      { channels: ['x'] },
      { channels: ['mdr', 'mdr'] },
      { $set: {} },
      { facility: { name: 'Ort', url: 'http://localhost' } },
      { stop: { id: '?x', name: 'Ort' } },
      { guides: [{ title: 'TV', steps: [] }] },
      { guides: [{ title: 'TV', steps: [{ text: 'TV', photoId: '../' }] }] },
      { recipes: [{ ...plan, steps: [{ text: 'Tee', minutes: 0 }] }] },
    ]) {
      expect(everydayUpdate.safeParse(bad).success).toBe(false);
    }
  });
  it('keeps bounded recipe ingredients, step photos and family recordings', () => {
    const meal = { title: 'Apfelkuchen', ingredients: ['2 Äpfel', 'Zimt'],
      steps: [{ text: 'Mischen', photoId: 'a'.repeat(24), audioId: 'b'.repeat(24) }] };
    expect(settingsForCompanion(everydayUpdate.parse({ recipes: [meal] })).recipes).toEqual([meal]);
    for (const edit of [
      { ingredients: [''] }, { ingredients: Array(25).fill('Mehl') }, { ingredients: ['Ei\nMehl'] },
      { steps: [{ text: 'Tipp', audioId: '../audio' }] },
    ]) expect(everydayUpdate.safeParse({ recipes: [{ ...meal, ...edit }] }).success).toBe(false);
  });
  it('only projects the facility name and provides defaults for old records', () => {
    expect(
      settingsForCompanion({ facility: { name: 'Ort', urlCiphertext: 'a', urlIv: 'b', urlAuthTag: 'c' } }),
    ).toEqual({
      facility: { name: 'Ort' },
      channels: ['daserste', 'mdr', 'arte'],
      stop: null,
      recipes: [],
      guides: [],
    });
  });
  it('normalizes ARD time slots with timezone and ignores missing times', () => {
    const item = { title: 'Film', channel: { name: 'MDR' }, duration: 3600, beginNet: '2026-03-29T20:15:00+02:00' };
    const start = Date.parse('2026-03-29T18:15:00Z');
    expect(
      parseProgram({
        channels: [{ id: 'mdr', timeSlots: [[item], [item, {}, { ...item, channel: { name: 'MDR Sachsen' } }]] }],
      }),
    ).toEqual([
      { name: 'MDR', station: 'mdr', title: 'Film', start, end: start + 3600000 },
      { name: 'MDR Sachsen', station: 'mdr', title: 'Film', start, end: start + 3600000 },
    ]);
  });
  it('keeps cancellations explicit and orders by updated departures', () => {
    const ride = {
      transportation: { name: 'Bus 1', destination: { name: 'Zentrum' } },
      departureTimePlanned: '2026-12-22T12:15:00Z',
    };
    const times = parseDepartures(
      {
        stopEvents: [
          { ...ride, departureTimeEstimated: '2026-12-22T12:25:00Z' },
          { ...ride, isCancelled: true },
          {},
          { ...ride, departureTimePlanned: '2026-12-22T11:25:00Z' },
        ],
      },
      Date.parse('2026-12-22T12:14:00Z'),
    );
    expect(times.map(({ live, cancelled }) => [live, cancelled])).toEqual([
      [false, true],
      [true, false],
    ]);
  });
});
