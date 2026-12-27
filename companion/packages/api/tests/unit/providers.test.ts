import { describe, expect, it } from 'vitest';
import { DEFAULT_PROVIDER_COLOR, configuredProviders } from '../../src/apps/providers.js';

const provider = {
  id: '550e8400-e29b-41d4-a716-446655440001',
  name: 'Apotheke am Markt',
  category: 'Apotheke',
  phoneNumber: '+49345123456',
  phoneType: 'landline',
  openingHours: 'Mo–Fr: 08:00–18:00 Uhr',
};

describe('configuredProviders', () => {
  it('keeps a provider color and normalizes it for the device', () => {
    expect(configuredProviders([{ ...provider, color: '#b85c38' }])).toEqual([
      { ...provider, color: '#B85C38' },
    ]);
  });

  it('uses the existing green for provider records saved before colors were configurable', () => {
    expect(configuredProviders([provider])[0]?.color).toBe(DEFAULT_PROVIDER_COLOR);
  });
});
