import { describe, expect, it } from 'vitest';
import { matchAnaboxRemovals } from '../../src/apps/anabox.events.js';
const device = { kind: 'anabox-smart' };
const date = '2026-09-12T05:30:00Z'; // Saturday 07:30 Berlin: morning cup 6.
const occurrences = [{ date, timeCategory: 'morning' }];
const event = (time: string, off: unknown = 6) => ({ EventTimestamp: time, EventMessage: { off } });
const caseEvent = (time = date, status: unknown = 0, cup: unknown = 6) => ({
  EventType: 'CaseTrigger', EventTimestamp: Date.parse(time), CaseStatus: status, CaseNumber: cup,
});
const now = new Date('2026-09-12T08:00:00Z');
const match = (events: any[], entries = occurrences) => matchAnaboxRemovals(entries, device, 'Europe/Berlin', events, now);
describe('ANABOX physical removal matching', () => {
  it('matches the physical event even with a zero-dose placeholder and no intake.time', () => {
    expect(match([event(date)], [{ ...occurrences[0], amount: 0 }]).get(new Date(date).toISOString())).toBe(new Date(date).toISOString());
  });
  it('accepts the numeric millisecond timestamps returned by the live API', () => {
    const timestamp = 1789191042051;
    expect(match([{ EventTimestamp: timestamp, EventMessage: { off: 6 } }]).get(new Date(date).toISOString())).toBe(new Date(timestamp).toISOString());
  });
  it('matches a CaseTrigger removal using the sensor timestamp, not cloud arrival time', () => {
    expect(match([{ ...caseEvent(), AwsTimestamp: now.getTime(), DeviceMessageCount: 12 }])
      .get(new Date(date).toISOString())).toBe(new Date(date).toISOString());
  });
  it.each([1, null, undefined, '0', false, 2])('rejects CaseStatus %s even when alarm removal fields are present', status => {
    expect(match([{ ...caseEvent(), CaseStatus: status, EventMessage: { off: 6 } }]).size).toBe(0);
  });
  it('keeps the earliest removal across both sources, duplicates and out-of-order reinsertion', () => {
    const events = [caseEvent('2026-09-12T05:36:00Z', 1), event('2026-09-12T05:35:00Z'), caseEvent(), caseEvent()];
    expect([...match(events)]).toEqual([[new Date(date).toISOString(), new Date(date).toISOString()]]);
  });
  it('applies cup, time-window and ambiguity checks to CaseTrigger removals', () => {
    expect(match([
      caseEvent(date, 0, 5), caseEvent(date, 0, 0), caseEvent(date, 0, 29), caseEvent(date, 0, 6.5),
      caseEvent(date, 0, null), caseEvent('bad'), caseEvent('2026-09-12T05:29:59Z'),
      caseEvent('2026-09-12T06:30:01Z'), caseEvent('2026-09-13T05:30:00Z'),
    ]).size).toBe(0);
    expect(match([caseEvent('2026-09-12T06:00:00Z')], [
      ...occurrences, { date: '2026-09-12T05:45:00Z', timeCategory: 'morning' },
    ]).size).toBe(0);
  });
  it('does not interpret unrelated event types as removals', () => {
    expect(match([{ ...event(date), EventType: 'settings' }]).size).toBe(0);
    expect(match([{ ...event(date), EventType: 'alarm' }]).size).toBe(1);
  });
  it('deduplicates baked/template copies and keeps the first removal', () => {
    expect(match([event('2026-09-12T05:35:00Z'), event(date), event(date)], [...occurrences, ...occurrences]).get(new Date(date).toISOString())).toBe(new Date(date).toISOString());
  });
  it('rejects wrong cups, earlier openings, late, future and malformed events', () => {
    expect(match([event(date, 5), event('2026-09-12T05:29:59Z'), event('2026-09-12T06:30:01Z'), event('2026-09-13T05:30:00Z'), event('bad'), { EventTimestamp: date, EventMessage: { on: 6 } }]).size).toBe(0);
  });
  it('does not guess between two eligible doses for the same cup', () => {
    expect(match([event('2026-09-12T06:00:00Z')], [...occurrences, { date: '2026-09-12T05:45:00Z', timeCategory: 'morning' }]).size).toBe(0);
  });
  it('uses the patient local weekday across UTC midnight', () => {
    const at = '2026-09-11T22:30:00Z';
    expect(match([event(at)], [{ date: at, timeCategory: 'morning' }]).size).toBe(1);
  });
  it('does not treat manual confirmation as a physical removal', () => {
    expect(match([], [{ ...occurrences[0], intakeTime: date }]).size).toBe(0);
  });
  it('uses the configured timeout', () => {
    expect(matchAnaboxRemovals(occurrences, device, 'Europe/Berlin', [event('2026-09-12T07:00:00Z')], now, 120).size).toBe(1);
  });
  it('rejects rotating layouts without a known filling window', () => {
    expect(() => matchAnaboxRemovals(occurrences, { ...device, meta: { experimentalSmart7Intakes4Days: true } }, 'Europe/Berlin', [], now)).toThrow(/filling window/);
  });
});
