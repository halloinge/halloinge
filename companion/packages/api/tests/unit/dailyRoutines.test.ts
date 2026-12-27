import { describe, expect, it } from 'vitest';
import { configuredDailyRoutines } from '../../src/apps/dailyRoutines.js';

const routine = {
  id: '550e8400-e29b-41d4-a716-446655440000',
  kind: 'check_in',
  title: 'Morgen-Check-in',
  prompt: 'Wie geht es Ihnen heute?',
  time: '09:00',
  daysOfWeek: [1, 2, 3, 4, 5],
  enabled: true,
  responseOptions: [
    { id: 'good', label: 'Gut' },
    { id: 'need_help', label: 'Ich brauche Unterstützung' },
  ],
  snoozeMinutes: 15,
};

describe('daily routine settings normalization', () => {
  it('normalizes safe entries and removes duplicate IDs', () => {
    expect(
      configuredDailyRoutines([
        {
          ...routine,
          id: routine.id.toUpperCase(),
          title: ` ${routine.title} `,
          daysOfWeek: [5, 1, 1, 3, 2, 4],
        },
        routine,
      ])
    ).toEqual([routine]);
  });

  it('drops entries without a schedule or response choice', () => {
    expect(
      configuredDailyRoutines([
        { ...routine, daysOfWeek: [] },
        { ...routine, id: 'c746127a-a27a-41c9-928a-8c346f3e95c8', responseOptions: [] },
      ])
    ).toEqual([]);
  });
});
