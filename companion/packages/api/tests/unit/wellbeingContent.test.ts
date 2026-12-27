import { describe, expect, it } from 'vitest';
import {
  configuredActivationEntries,
  configuredBiographyEntries,
  configuredMovementEntries,
  DEFAULT_ACTIVATION_ENTRIES,
  DEFAULT_BIOGRAPHY_ENTRIES,
  DEFAULT_MOVEMENT_ENTRIES,
} from '../../src/apps/wellbeingContent.js';

describe('wellbeing content normalization', () => {
  it('provides useful defaults for existing patients', () => {
    expect(configuredActivationEntries(undefined)).toEqual(DEFAULT_ACTIVATION_ENTRIES);
    expect(configuredMovementEntries([])).toEqual(DEFAULT_MOVEMENT_ENTRIES);
    expect(configuredBiographyEntries(null)).toEqual(DEFAULT_BIOGRAPHY_ENTRIES);
  });

  it('normalizes patient-specific activation, movement, and biography entries', () => {
    expect(
      configuredActivationEntries([
        {
          id: '550e8400-e29b-41d4-a716-446655440000',
          title: ' Wörter finden ',
          prompt: ' Finden Sie drei Wörter. ',
          instructions: [' Starten ', ' Weiter '],
          durationMinutes: 5,
          category: 'thinking',
        },
      ])
    ).toEqual([
      {
        id: '550e8400-e29b-41d4-a716-446655440000',
        title: 'Wörter finden',
        prompt: 'Finden Sie drei Wörter.',
        instructions: ['Starten', 'Weiter'],
        durationMinutes: 5,
        category: 'thinking',
      },
    ]);

    expect(
      configuredMovementEntries([
        {
          id: '650e8400-e29b-41d4-a716-446655440000',
          title: 'Arme bewegen',
          prompt: 'Ganz langsam.',
          instructions: ['Arme anheben'],
          durationMinutes: 4,
          intensity: 'very_gentle',
          seated: true,
          safetyNote: 'Bei Beschwerden aufhören.',
        },
      ])[0]
    ).toMatchObject({ title: 'Arme bewegen', seated: true });

    expect(
      configuredBiographyEntries([
        {
          id: '750e8400-e29b-41d4-a716-446655440000',
          title: 'Ein besonderer Ort',
          prompt: 'Welcher Ort war Ihnen wichtig?',
          followUpPrompts: ['Wer war dort bei Ihnen?'],
          durationMinutes: 10,
          theme: 'places',
        },
      ])[0]
    ).toMatchObject({ title: 'Ein besonderer Ort', theme: 'places' });
  });

  it('falls back safely when customized entries are malformed', () => {
    expect(configuredMovementEntries([{ id: 'not-a-uuid' }])).toEqual(DEFAULT_MOVEMENT_ENTRIES);
    expect(configuredBiographyEntries([{ id: 'not-a-uuid' }])).toEqual(DEFAULT_BIOGRAPHY_ENTRIES);
  });
});
