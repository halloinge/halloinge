import { describe, expect, it, vi } from 'vitest';
import { everydayUpdate, settingsForCompanion } from '../../src/apps/everyday.js';
import { configuredControllerSettings } from '../../src/apps/controllerSettings.js';
import { prepareEveryday } from '../../src/apps/everyday.service.js';

const { findOne } = vi.hoisted(() => ({ findOne: vi.fn() }));
vi.mock('../../src/apps/apps.model.js', () => ({ default: { findOne } }));
const book = { id: '084a87ce-30d3-4163-90e0-0338b19410d2', title: 'Abend', cover: 'c'.repeat(24), chapters: ['a'.repeat(24)] };

describe('Audiobook shelf', () => {
  it('only accepts bounded books with local media IDs and a unique stable ID', () => {
    expect(settingsForCompanion(everydayUpdate.parse({ books: [book] })).books).toEqual([book]);
    for (const books of [[book, book], [{ ...book, chapters: [] }], [{ ...book, cover: '../photo' }],
      [{ ...book, chapters: ['https://example.test'] }], [{ ...book, chapters: [...book.chapters, ...book.chapters] }]]) {
      expect(everydayUpdate.safeParse({ books }).success).toBe(false);
    }
    const card = { uid: '12345678', action: 'book', name: book.title, target: book.id };
    expect(configuredControllerSettings({ cards: [card] }).cards).toEqual([card]);
    expect(configuredControllerSettings({ cards: [{ ...card, target: 'x' }] }).cards).toBeUndefined();
  });

  it('checks audio and cover ownership within the selected patient album', async () => {
    const photos = [{ _id: book.cover, contentType: 'image/png' }, { _id: book.chapters[0], contentType: 'audio/mpeg' }];
    findOne.mockReturnValue({ select: async () => ({ photos }) });
    await expect(prepareEveryday({ books: [book] }, 'patient')).resolves.toEqual({ books: [book] });
    expect(findOne).toHaveBeenCalledWith({ patient: 'patient' });
    photos.pop();
    await expect(prepareEveryday({ books: [book] }, 'patient')).rejects.toThrow();
    await expect(prepareEveryday({ books: [{ ...book, chapters: [book.cover] }] }, 'patient')).rejects.toThrow();
  });
});
