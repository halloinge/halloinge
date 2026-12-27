import { describe, expect, it } from 'vitest';
import {
  configuredControllerSettings,
  DEFAULT_CONTROLLER_SETTINGS,
} from '../../src/apps/controllerSettings.js';

describe('controller settings', () => {
  it('keeps the external controller disabled by default and uses standard bindings', () => {
    expect(configuredControllerSettings(null)).toEqual(DEFAULT_CONTROLLER_SETTINGS);
    expect(DEFAULT_CONTROLLER_SETTINGS.enabled).toBe(false);
  });

  it('only enables the external controller when it is explicitly activated', () => {
    expect(configuredControllerSettings({ enabled: true }).enabled).toBe(true);
    expect(configuredControllerSettings({}).enabled).toBe(false);
  });

  it('keeps remote bindings and fills controls missing from older settings', () => {
    expect(
      configuredControllerSettings({
        enabled: false,
        bindings: {
          topLeft: 'assistant',
          topRight: 'none',
          rotateClockwise: 'previous',
          rotateCounterClockwise: 'next',
        },
      })
    ).toEqual({
      enabled: false,
      bindings: {
        topLeft: 'assistant',
        topRight: 'none',
        rotateClockwise: 'previous',
        rotateCounterClockwise: 'next',
        knobPress: 'back',
      },
    });
  });
});
