import { describe, expect, it } from 'vitest';
import { configuredPictureQuizEntries } from '../../src/apps/pictureQuiz.js';

const entry = {
  id: 'd4400000-0000-4000-8000-000000000001',
  photoId: '507f1f77bcf86cd799439011',
  question: 'Wer ist auf diesem Foto?',
  answer: 'Maria und Paul im Garten',
  conversationPrompt: 'Was haben Sie im Garten gern gemacht?',
};

describe('personal picture quiz settings', () => {
  it('normalizes valid cards', () => {
    expect(configuredPictureQuizEntries([{ ...entry, question: ` ${entry.question} ` }])).toEqual([entry]);
  });

  it('drops malformed and duplicate cards', () => {
    expect(
      configuredPictureQuizEntries([
        entry,
        { ...entry, id: 'd4400000-0000-4000-8000-000000000002' },
        { ...entry, id: 'invalid', photoId: '507f1f77bcf86cd799439012' },
      ])
    ).toEqual([entry]);
  });
});
