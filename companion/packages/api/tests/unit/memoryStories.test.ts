import { describe, expect, it } from 'vitest';
import { memoryWrite, storyFilter } from '../../src/apps/memoryStories.js';

const scope = { patient: '1'.repeat(24), organization: '2'.repeat(24) };
const id = 'a'.repeat(24);
const body = {
  action: 'create', title: 'Unser Haus', photo: 'data:image/jpeg;base64,/9j/AA==',
  voice: 'data:audio/webm;base64,QQ==', x: 0, y: 1, onDevice: false, viewers: [],
};

describe('private memories', () => {
  it('requires explicit choices, local media and bounded coordinates', () => {
    expect(memoryWrite.parse(body)).toEqual(body);
    for (const bad of [{ onDevice: undefined }, { author: id }, { viewers: [id, id] },
      { x: 2 }, { y: -1 }, { map: 'https://example.com' }, { photo: 'data:image/svg+xml;base64,AAAA' },
      { voice: 'https://example.com' }]) {
      expect(memoryWrite.safeParse({ ...body, ...bad }).success).toBe(false);
    }
  });
  it('scopes both the list and the detail to explicit device shares', () => {
    expect(storyFilter(scope, null)).toEqual({ ...scope, onDevice: true });
  });
  it('keeps ownership and removes read access once a viewer loses contact rights', () => {
    expect(storyFilter(scope, { id, contacts: [{ id, name: 'Lea' }] }))
      .toEqual({ ...scope, $or: [{ author: id }, { viewers: id }] });
    expect(storyFilter(scope, { id, contacts: [] })).toEqual({ ...scope, $or: [{ author: id }] });
  });
});
