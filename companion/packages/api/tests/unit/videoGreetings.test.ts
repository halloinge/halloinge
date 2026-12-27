import { beforeEach, describe, expect, it, vi } from 'vitest';
import { dueGreetings, greetingChange, manageGreetings, readGreeting } from '../../src/apps/videoGreetings.js';

const mocks = vi.hoisted(() => ({
  findOne: vi.fn(), find: vi.fn(), updateOne: vi.fn(), create: vi.fn(), findOneAndDelete: vi.fn(),
  user: vi.fn(), users: vi.fn(), settings: vi.fn(), reserveStorage: vi.fn(), releaseStorage: vi.fn(),
}));
vi.mock('../../src/apps/apps.model.js', () => ({ default: { findOne: mocks.settings } }));
vi.mock('../../src/apps/videoGreeting.model.js', () => ({ default: mocks }));
vi.mock('../../src/storageUsage/storageUsage.service.js', () => mocks);
vi.mock('@internetderdinge/api', () => ({ catchAsync: (handler: unknown) => handler, User: { findOne: mocks.user, find: mocks.users } }));

const id = '65a63cfdc48687aa35b8a981';
const sender = '65a63cfdc48687aa35b8a982';
const scope = { organization: 'group', patient: 'patient' };
const contacts = [{ kind: 'memo', user: sender, name: 'Lea', image: 'data:image/jpeg;base64,YQ==' }];
const res: any = { locals: { device: scope, appsPatient: scope }, send: vi.fn(), end: vi.fn() };
const sendAt = new Date(Date.now() + 1800000).toISOString();
const post = (body: unknown) => (manageGreetings as any)({ auth: { sub: 'person' }, params: { patientId: scope.patient }, method: 'POST', body }, res);
beforeEach(() => {
  vi.clearAllMocks();
  res.set = res.status = res.type = vi.fn(() => res);
  mocks.user.mockResolvedValue({ _id: sender });
  mocks.users.mockReturnValue({ select: async () => [{ _id: sender }] });
  mocks.settings.mockReturnValue({ select: async () => ({ call: { contacts } }) });
});
describe('scheduled video greetings', () => {
  it('binds creation to the signed-in contact and recipient, validates the media and reserves storage', async () => {
    const data = Buffer.from('1a45dfa30000000000000000', 'hex').toString('base64');
    const input = { action: 'schedule', sendAt, contentType: 'video/webm', data };
    expect(greetingChange.safeParse({ ...input, sender: 'forged' }).success).toBe(false);
    await post({ ...input, data: 'AAAAAAAAAAAAAAAA' });
    await post({ ...input, sendAt: new Date(0).toISOString() });
    expect(mocks.create).not.toHaveBeenCalled();
    await post(input);
    expect(mocks.reserveStorage).toHaveBeenCalledWith(scope.organization, 12);
    expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({ ...scope, sender, sendAt: new Date(sendAt) }));
  });
  it('guards moving and removal by recipient and authenticated author', async () => {
    mocks.updateOne.mockResolvedValue({ matchedCount: 0 });
    await post({ action: 'move', id, sendAt });
    expect(mocks.updateOne).toHaveBeenCalledWith({ ...scope, sender, _id: id, sendAt: { $gt: expect.any(Date) } }, { $set: { sendAt: new Date(sendAt) } });
    expect(res.status).toHaveBeenCalledWith(409);
    mocks.findOneAndDelete.mockResolvedValue({ size: 12 });
    await post({ action: 'remove', id });
    expect(mocks.findOneAndDelete).toHaveBeenCalledWith({ ...scope, sender, _id: id });
    expect(mocks.releaseStorage).toHaveBeenCalledWith(scope.organization, 12);
  });
  it('applies the same server-side due date and profile checks to metadata and raw bytes', async () => {
    const expected = { ...scope, sender: { $in: [sender] }, sendAt: { $lte: expect.any(Date) } };
    mocks.find.mockReturnValue({ sort: () => ({ limit: async () => [{ _id: id, sender, sendAt: new Date(), data: 'hidden' }] }) });
    const output = await dueGreetings(scope, contacts);
    expect(mocks.find).toHaveBeenCalledWith(expected);
    expect(output[0]).toMatchObject({ senderName: 'Lea', poster: contacts[0].image });
    expect(output[0]).not.toHaveProperty('data');
    mocks.findOne.mockReturnValue({ select: async () => null });
    await (readGreeting as any)({ params: { greetingId: id }, query: { patient: 'other' } }, res);
    expect(mocks.findOne).toHaveBeenCalledWith({ ...expected, _id: id });
    expect(res.status).toHaveBeenCalledWith(404);
  });
  it('hides greetings for a removed or revoked sender', async () => {
    mocks.users.mockReturnValue({ select: async () => [] });
    expect(await dueGreetings(scope, contacts)).toEqual([]);
    expect(await dueGreetings(scope, [])).toEqual([]);
    expect(mocks.find).not.toHaveBeenCalled();
    await (readGreeting as any)({ params: { greetingId: id } }, res);
    expect(mocks.findOne).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(404);
  });
});
