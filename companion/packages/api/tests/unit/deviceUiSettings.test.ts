import { describe, expect, it } from 'vitest';
import { deviceUiSettingsSchema } from '../../src/apps/apps.schemas.js';
import {
  configuredDeviceUiSettings,
  DEFAULT_DEVICE_UI_SETTINGS,
} from '../../src/apps/deviceUiSettings.js';

describe('device UI settings', () => {
  it('opens cards directly by default', () => {
    expect(configuredDeviceUiSettings(null)).toEqual(DEFAULT_DEVICE_UI_SETTINGS);
  });

  it('keeps supported modes and repairs unknown values', () => {
    expect(configuredDeviceUiSettings({ cardActivation: 'selectThenOpen' })).toEqual({
      addressMode: 'formal',
      cardActivation: 'selectThenOpen',
      reduceMotion: false,
      swipeGestures: true,
      buttonSounds: true,
    });
    expect(configuredDeviceUiSettings({ cardActivation: 'tripleTap' })).toEqual(
      DEFAULT_DEVICE_UI_SETTINGS
    );
  });

  it('enables reduced motion only for an explicit boolean preference', () => {
    expect(configuredDeviceUiSettings({ reduceMotion: true }).reduceMotion).toBe(true);
    for (const reduceMotion of [false, undefined, null, 'true', 1]) {
      expect(configuredDeviceUiSettings({ reduceMotion }).reduceMotion).toBe(false);
    }
  });
});

it('preserves only explicit supported power preferences without changing existing devices', () => {
  for (const powerButtonMode of ['screen-off', 'suspend']) {
    expect(configuredDeviceUiSettings({ powerButtonMode }).powerButtonMode).toBe(powerButtonMode);
  }
  for (const powerButtonMode of [undefined, null, '', 'shutdown']) {
    expect(configuredDeviceUiSettings({ powerButtonMode })).not.toHaveProperty('powerButtonMode');
  }
});

it('validates the remote power mode and keeps it in settings snapshots', () => {
  for (const powerButtonMode of ['screen-off', 'suspend']) {
    expect(deviceUiSettingsSchema.parse({ powerButtonMode }).powerButtonMode).toBe(powerButtonMode);
  }
  expect(deviceUiSettingsSchema.safeParse({ powerButtonMode: 'shutdown' }).success).toBe(false);
});


it('defaults swipe gestures on and preserves explicit disabling throughout validation', () => {
  expect(configuredDeviceUiSettings({}).swipeGestures).toBe(true);
  expect(deviceUiSettingsSchema.parse({}).swipeGestures).toBe(true);
  for (const swipeGestures of [true, false]) {
    expect(configuredDeviceUiSettings(deviceUiSettingsSchema.parse({ swipeGestures })).swipeGestures)
      .toBe(swipeGestures);
  }
  expect(deviceUiSettingsSchema.safeParse({ swipeGestures: 'false' }).success).toBe(false);
});


it('enables button sounds by default and validates both switch states', () => {
  expect(configuredDeviceUiSettings({}).buttonSounds).toBe(true);
  expect(deviceUiSettingsSchema.parse({}).buttonSounds).toBe(true);
  for (const buttonSounds of [true, false]) {
    expect(configuredDeviceUiSettings(deviceUiSettingsSchema.parse({ buttonSounds })).buttonSounds)
      .toBe(buttonSounds);
  }
  expect(deviceUiSettingsSchema.safeParse({ buttonSounds: 'false' }).success).toBe(false);
});


it('defaults legacy profiles to formal address and validates explicit choices', () => {
  for (const addressMode of [undefined, null, '', 'Sie', 'du', true, 1]) {
    expect(configuredDeviceUiSettings({ addressMode }).addressMode).toBe('formal');
  }
  expect(deviceUiSettingsSchema.parse({}).addressMode).toBe('formal');
  for (const addressMode of ['formal', 'informal']) {
    expect(configuredDeviceUiSettings(deviceUiSettingsSchema.parse({ addressMode })).addressMode).toBe(addressMode);
  }
  expect(deviceUiSettingsSchema.safeParse({ addressMode: 'du' }).success).toBe(false);
});

it('accepts a shared reading and controller profile, rejecting malformed choices', async () => {
  const { updateAppsSchema } = await import('../../src/apps/apps.schemas.js');
  const deviceUi = { textSize: 'large', announceSelection: true };
  const profile = updateAppsSchema.body.parse({
    organization: '65a63cfdc48687aa35b8a97f',
    controller: {
      enabled: true,
      bindings: { topLeft: 'readSelection', topRight: 'select', rotateClockwise: 'next',
        rotateCounterClockwise: 'previous', knobPress: 'back' },
    },
    deviceUi,
  });
  expect(configuredDeviceUiSettings(profile.deviceUi)).toMatchObject(deviceUi);
  expect(profile.controller?.bindings.topLeft).toBe('readSelection');
  expect(deviceUiSettingsSchema.safeParse({ textSize: 'huge' }).success).toBe(false);
  expect(deviceUiSettingsSchema.safeParse({ announceSelection: 'true' }).success).toBe(false);
});
