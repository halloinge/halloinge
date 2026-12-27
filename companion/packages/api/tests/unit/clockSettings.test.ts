import { describe, expect, it } from 'vitest';
import { configuredClockSettings } from '../../src/apps/clockSettings.js';

describe('clock defaults', () => {
  it('keeps existing clocks digital and returns the selected style', () => {
    expect(configuredClockSettings(null).displayMode).toBe('digital');
    expect(configuredClockSettings({ timeZone: 'Europe/Berlin' }).displayMode).toBe('digital');
    expect(configuredClockSettings({ displayMode: 'analog' }).displayMode).toBe('analog');
    expect(configuredClockSettings({ displayMode: 'digital' }).displayMode).toBe('digital');
  });
});
