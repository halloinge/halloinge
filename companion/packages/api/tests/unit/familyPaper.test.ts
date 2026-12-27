import { describe, expect, it, vi } from 'vitest';
const model = vi.hoisted(() => ({ findOne: vi.fn(), updateOne: vi.fn() }));
vi.mock('../../src/apps/apps.model.js', () => ({ default: model }));
vi.mock('@internetderdinge/api', () => ({ catchAsync: (handler: unknown) => handler }));
import { paperChange, publishedIssue, updatePaper } from '../../src/apps/familyPaper.js';
import { listDeviceMailbox } from '../../src/apps/familyMailbox.js';

const photoId = '65a63cfdc48687aa35b8a981';
const issue = { pages: [{ headline: 'Sonntag', text: 'Das erste Tor!', photoId }] };
const draft = { pages: [{ headline: 'Noch geheim', text: 'Geburtstag' }] };
const scope = { patient: 'patient', organization: 'family' };
const response = () => {
  const res: any = { locals: { appsPatient: { organization: 'family' }, device: scope }, end: vi.fn(), send: vi.fn() };
  res.status = vi.fn(() => res);
  res.set = vi.fn(() => res);
  return res;
};
describe('family paper', () => {
  it('limits pages, photos and authored copy', () => {
    const publish = { action: 'publish', revision: 3, issue };
    expect(paperChange.safeParse(publish).success).toBe(true);
    for (const pages of [[], Array(13).fill(issue.pages[0]), ...[{ photoId: 'https://other' }, { text: ' ' }, { text: 'a'.repeat(131) }, { headline: ' ' }].map(p => [{ ...issue.pages[0], ...p }])]) {
      expect(paperChange.safeParse({ ...publish, issue: { pages } }).success).toBe(false);
    }
    expect(publishedIssue({ revision: 2, draft, published: null })).toBeNull();
  });
  it('sends only the published copy to the paired device', async () => {
    const res = response();
    model.findOne.mockReturnValue({ select: async () => ({ familyPaper: { revision: 8, draft, published: issue } }) });
    await (listDeviceMailbox as any)({}, res);
    expect(model.findOne).toHaveBeenCalledWith(scope);
    expect(res.send).toHaveBeenCalledWith({ results: [], paper: issue });
  });
  it('requires an unmodified revision and an image of the right organization and patient', async () => {
    const res = response();
    model.updateOne.mockResolvedValue({ matchedCount: 0 });
    await (updatePaper as any)({ params: { patientId: 'patient' }, body: { action: 'publish', revision: 3, issue } }, res);
    expect(model.updateOne).toHaveBeenCalledWith({
      ...scope, 'familyPaper.revision': 3,
      $and: [{ photos: { $elemMatch: { _id: photoId, contentType: /^image\// } } }],
    }, { $set: { 'familyPaper.revision': 4, 'familyPaper.draft': null, 'familyPaper.published': issue } });
    expect(res.status).toHaveBeenCalledWith(409);
  });
  it('edits the next issue without changing the last publication and allows withdrawal', async () => {
    const res = response();
    model.updateOne.mockResolvedValue({ matchedCount: 1 });
    for (const [action, fields] of [
      ['save', { 'familyPaper.draft': draft }], ['withdraw', { 'familyPaper.published': null }], ['discard', { 'familyPaper.draft': null }],
    ] as const) {
      await (updatePaper as any)({ params: { patientId: 'patient' }, body: { action, revision: 5, ...(action === 'save' && { issue: draft }) } }, res);
      expect(model.updateOne).toHaveBeenLastCalledWith({ ...scope, 'familyPaper.revision': 5 }, { $set: { 'familyPaper.revision': 6, ...fields } });
      expect(res.status).toHaveBeenCalledWith(204);
    }
  });
});
