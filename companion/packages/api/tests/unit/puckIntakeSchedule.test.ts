import { describe, expect, it } from 'vitest';
import { acceptsPuckTrigger, puckIntakeSchedule } from '../../src/devices/puckIntakeSchedule.js';
import { intakeDetectionSchema } from '../../src/apps/apps.schemas.js';
const address = 'AA:BB:CC:DD:EE:FF';
const settings = {
  enabled: true,
  triggerSource: 'puck' as const,
  puckAddress: address,
  timeZone: 'Europe/Berlin',
  dailyTimes: ['08:00', '18:00'],
  timeoutMinutes: 60,
};
describe('Puck intake scheduling without ANABOX', () => {
  it('uses local daily times, stable keys and no inferred removal', () => {
    const now = new Date('2026-10-22T08:00:00Z');
    const plan = puckIntakeSchedule('patient', settings, now);
    expect(plan.connected).toBe(true);
    expect(plan.entries).toHaveLength(6);
    expect(plan.entries[2].scheduledAt).toBe('2026-10-22T06:00:00.000Z');
    expect(plan.entries[2].cupRemovedAt).toBeNull();
    expect(plan.entries[2].key).toBe(
      puckIntakeSchedule('patient', settings, new Date('2026-10-22T10:00:00Z')).entries[2].key
    );
    expect(plan.entries[2].key).not.toBe(puckIntakeSchedule('other-patient', settings, now).entries[2].key);
  });
  it('handles midnight, duplicate times and DST without creating two occurrences', () => {
    const plan = puckIntakeSchedule(
      'p',
      { ...settings, dailyTimes: ['08:00', '08:00', '00:00'] },
      new Date('2026-10-25T12:00:00Z')
    );
    expect(plan.entries).toHaveLength(6);
    expect(plan.entries.map((e) => e.scheduledAt)).toContain('2026-10-25T07:00:00.000Z');
    expect(plan.entries.map((e) => e.scheduledAt)).toContain('2026-10-24T22:00:00.000Z');
    const spring = puckIntakeSchedule('p', { ...settings, dailyTimes: ['02:30'] }, new Date('2026-03-29T12:00:00Z'));
    expect(spring.entries).toHaveLength(2);
    const autumn = puckIntakeSchedule('p', { ...settings, dailyTimes: ['02:30'] }, new Date('2026-10-25T12:00:00Z'));
    expect(autumn.entries).toHaveLength(3);
  });
  it('accepts only six uppercase hexadecimal bytes separated by colons', () => {
    const valid = (puckAddress: string) => intakeDetectionSchema.safeParse({ ...settings, puckAddress }).success;
    expect(valid('00:11:AA:0F:6D:FF')).toBe(true);
    for (const invalid of ['aa:bb:cc:dd:ee:ff', 'AA:BB:CC:DD:EE', 'AA:BB:CC:DD:EE:FG', 'AA-BB-CC-DD-EE-FF']) {
      expect(valid(invalid)).toBe(false);
    }
  });
  it('requires a selected Puck and valid times only when enabled in Puck mode', () => {
    expect(intakeDetectionSchema.safeParse(settings).success).toBe(true);
    for (const patch of [{ puckAddress: null }, { dailyTimes: [] }, { dailyTimes: ['25:00'] }, { timeZone: 'Mars' }])
      expect(intakeDetectionSchema.safeParse({ ...settings, ...patch }).success).toBe(false);
    expect(intakeDetectionSchema.parse({ enabled: true }).triggerSource).toBe('anabox');
  });
});
describe('Puck trigger acceptance', () => {
  const now = Date.parse('2026-10-22T06:05:00Z');
  const input = {
    settings,
    now,
    occurrence: { scheduledAt: '2026-10-22T06:00:00Z' },
    signal: { address, at: new Date(now).toISOString(), test: false },
  };
  it('accepts only the configured Puck during a due intake window', () => {
    expect(acceptsPuckTrigger(input)).toBe(true);
    for (const patch of [{ enabled: false }, { triggerSource: 'anabox' as const }, { puckAddress: '11:22:33:44:55:66' }])
      expect(acceptsPuckTrigger({ ...input, settings: { ...settings, ...patch } })).toBe(false);
    expect(acceptsPuckTrigger({ ...input, occurrence: { scheduledAt: '2026-10-22T07:00:00Z' } })).toBe(false);
    expect(acceptsPuckTrigger({ ...input, now: now + 60 * 60_000 })).toBe(false);
  });
  it('rejects tests, stale/replayed signals and observations already in progress or finished', () => {
    for (const signal of [
      { ...input.signal, test: true },
      { ...input.signal, at: 'bad' },
      { ...input.signal, at: new Date(now - 16_000).toISOString() },
      { ...input.signal, at: new Date(now + 3000).toISOString() },
    ])
      expect(acceptsPuckTrigger({ ...input, signal })).toBe(false);
    for (const existing of [
      { isTest: true },
      { trigger: {} },
      { analysis: {} },
      { feedback: {} },
      { cupReceivedAt: 'date' },
      { problem: 'no_cup' },
    ])
      expect(acceptsPuckTrigger({ ...input, existing })).toBe(false);
  });
});

it('defaults ANABOX-trigger bypass off and persists only an explicit boolean', () => {
  expect(intakeDetectionSchema.parse({ enabled: true }).withoutAnaboxTrigger).toBe(false);
  expect(intakeDetectionSchema.parse({ enabled: true, withoutAnaboxTrigger: true }).withoutAnaboxTrigger).toBe(true);
  expect(intakeDetectionSchema.safeParse({ enabled: true, withoutAnaboxTrigger: 'true' }).success).toBe(false);
});
