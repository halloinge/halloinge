import { expect, test } from 'vitest';
import Apps from '../../src/apps/apps.model.js';
import { configuredControllerSettings, photoButtonsSchema } from '../../src/apps/controllerSettings.js';

const buttons = [
  { action: 'call', target: '65a63cfdc48687aa35b8a980', name: 'Anna', image: 'data:image/png;base64,abcd' },
  { action: 'radio', target: 'wdr-2', name: 'WDR 2' },
  { action: 'photos', name: 'Fotos' },
];

test('preserves order in stored controller settings', () => {
  const record = new Apps({ controller: { photoButtons: buttons } });
  expect(configuredControllerSettings(record.controller).photoButtons).toEqual(buttons);
  expect(configuredControllerSettings(record.toObject().controller).photoButtons).toEqual(buttons);
});

test('accepts only local images and known action formats', () => {
  expect(photoButtonsSchema.safeParse(buttons).success).toBe(true);
  for (const change of [{ target: 'not-an-id' }, { image: 'javascript:example' }, { action: 'open' }, { name: '' }]) {
    expect(photoButtonsSchema.safeParse([{ ...buttons[0], ...change }]).success).toBe(false);
  }
  expect(photoButtonsSchema.safeParse(buttons.concat(buttons)).success).toBe(false);
});

test('stores NFC mappings separately and rejects ambiguous or unsafe targets', () => {
  const cards = [
    ...buttons.map((item, i) => ({ ...item, uid: 'AA12345' + i })),
    { action: 'app', uid: '11223344556677', name: 'Wetter', target: 'weather' },
    { action: 'spotify', uid: '22334455667788', name: 'Musik', target: 'x'.repeat(22) },
  ];
  const record = new Apps({ controller: { cards, photoButtons: buttons } });
  expect(configuredControllerSettings(record.controller).cards).toEqual(cards);
  expect(configuredControllerSettings(record.toObject().controller).cards).toEqual(cards);
  for (const change of [{ uid: '123' }, { uid: cards[1].uid }, { action: 'app', target: 'settings' }, { action: 'spotify', target: 'bad' }]) {
    expect(configuredControllerSettings({ cards: [{ ...cards[0], ...change }, cards[1]] }).cards).toBeUndefined();
  }
});
