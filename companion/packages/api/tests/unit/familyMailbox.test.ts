import { beforeEach, describe, expect, it, vi } from 'vitest';
const { model } = vi.hoisted(() => ({ model: { findOne: vi.fn(), updateOne: vi.fn(), exists: vi.fn() } }));
vi.mock('../../src/apps/apps.model.js', () => ({ default: model }));
vi.mock('@internetderdinge/api', () => ({ catchAsync: (handler: unknown) => handler }));
import { mailboxEntries } from '../../src/apps/familyMailboxMetadata.js';
import { photoReplySchema, replyToPhoto, readPhotoReply, listDeviceMailbox, markDeviceMailboxOpened, mailboxOpenedSchema } from '../../src/apps/familyMailbox.js';
import { photoUploadSchema } from '../../src/apps/apps.schemas.js';

const patient = '65a63cfdc48687aa35b8a980';
const organization = '65a63cfdc48687aa35b8a97f';
const id = '65a63cfdc48687aa35b8a981';
const response = () => {
  const res: any = { locals: { device: { patient, organization } }, send: vi.fn(), end: vi.fn() };
  res.status = vi.fn(() => res); res.set = vi.fn(() => res); return res;
};
beforeEach(() => vi.clearAllMocks());

describe('family mailbox', () => {
  it('combines existing media and texts in chronological order without exposing file names or bytes', () => {
    const entries = mailboxEntries({ photos: [{ _id: id, caption: 'private-filename.jpg', contentType: 'image/jpeg', size: 10, data: Buffer.from('secret') }], homeScreenTexts: [{ _id: patient, text: 'Hallo Oma', createdAt: '2026-09-06T12:00:00Z' }] });
    expect(entries.map(entry => entry.kind)).toEqual(['text', 'media']);
    expect(entries[1].createdAt).toBe('2024-01-16T08:23:25.000Z');
    expect(entries[1]).not.toHaveProperty('caption'); expect(entries[1]).not.toHaveProperty('data');
    expect(entries[1].openedAt).toBeNull();
  });
  it('scopes device reads to the authenticated patient and organization', async () => {
    model.findOne.mockReturnValue({ select: vi.fn().mockResolvedValue({ photos: [] }) });
    const res = response();
    await (listDeviceMailbox as any)({ query: { patient: 'someone-else' } }, res);
    expect(model.findOne).toHaveBeenCalledWith({ patient, organization });
    expect(res.send).toHaveBeenCalledWith({ results: [] });
  });
  it('acknowledges only unacknowledged entries in the paired patient scope, retaining the first timestamp on retries', async () => {
    model.updateOne.mockResolvedValue({ modifiedCount: 1 }); model.exists.mockResolvedValue({ _id: patient });
    const res = response();
    await (markDeviceMailboxOpened as any)({ params: { kind: 'text', entryId: id }, body: { patient: 'other', openedAt: '1999-01-01' } }, res);
    expect(model.updateOne).toHaveBeenCalledWith({ patient, organization, homeScreenTexts: { $elemMatch: { _id: id, openedAt: null } } }, { $set: { 'homeScreenTexts.$.openedAt': expect.any(Date) } });
    expect(res.status).toHaveBeenCalledWith(204);
  });
  it('returns not found for missing and unassigned messages', async () => {
    model.exists.mockResolvedValue(null);
    const res = response();
    await (markDeviceMailboxOpened as any)({ params: { kind: 'media', entryId: id } }, res);
    expect(res.status).toHaveBeenCalledWith(404);
    vi.clearAllMocks(); res.locals.device.patient = null;
    await (markDeviceMailboxOpened as any)({ params: { kind: 'media', entryId: id } }, res);
    expect(model.updateOne).not.toHaveBeenCalled();
  });
  it('accepts supported voice formats through the existing upload contract and rejects arbitrary content', () => {
    for (const contentType of ['audio/webm', 'audio/mp4', 'audio/mpeg', 'audio/ogg', 'audio/wav']) {
      expect(photoUploadSchema.body.safeParse({ organization, contentType, data: 'YQ==' }).success).toBe(true);
    }
    expect(photoUploadSchema.body.safeParse({ organization, contentType: 'text/html', data: 'YQ==' }).success).toBe(false);
    expect(mailboxOpenedSchema.params.safeParse({ kind: 'other', entryId: id }).success).toBe(false);
    expect(mailboxOpenedSchema.params.safeParse({ kind: 'media', entryId: '../other' }).success).toBe(false);
  });
});


describe('photo replies', () => {
  it('only accepts a single scoped heart or a bounded voice reply', () => {
    expect(photoReplySchema.body.safeParse({ heart: true }).success).toBe(true);
    expect(photoReplySchema.body.safeParse({ heart: true, patient }).success).toBe(false);
    expect(photoReplySchema.body.safeParse({ contentType: 'audio/webm', data: 'a'.repeat(65537) }).success).toBe(false);
    expect(photoReplySchema.body.safeParse({ contentType: 'text/html', data: 'a'.repeat(16) }).success).toBe(false);
    expect(photoReplySchema.params.safeParse({ entryId: '../other' }).success).toBe(false);
  });

  it('heart changes are idempotent and only target images assigned to this device', async () => {
    model.updateOne.mockResolvedValue({ matchedCount: 1 });
    const res = response();
    await (replyToPhoto as any)({ params: { entryId: id }, body: { heart: true } }, res);
    expect(model.updateOne).toHaveBeenCalledWith(
      { patient, organization, photos: { $elemMatch: { _id: id, contentType: /^image\// } } },
      { $set: { 'photos.$.heart': true } },
    );
    expect(res.status).toHaveBeenCalledWith(204);
    res.locals.device.patient = null;
    await (replyToPhoto as any)({ params: { entryId: id }, body: { heart: false } }, res);
    expect(model.updateOne).toHaveBeenCalledTimes(1);
    expect(res.status).toHaveBeenCalledWith(403);
  });

  it('validates media signatures and never includes raw replies in the album', async () => {
    const res = response();
    await (replyToPhoto as any)({
      params: { entryId: id }, body: { contentType: 'audio/webm', data: 'a'.repeat(16) },
    }, res);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(model.updateOne).not.toHaveBeenCalled();
    model.updateOne.mockResolvedValue({ matchedCount: 1 });
    const voiceReply = Buffer.from('1a45dfa30123456789101112', 'hex');
    await (replyToPhoto as any)({
      params: { entryId: id }, body: { contentType: 'audio/webm', data: voiceReply.toString('base64') },
    }, res);
    expect(model.updateOne.mock.calls[0][1].$set['photos.$.voiceReply']).toEqual(voiceReply);
    const entries = mailboxEntries({ photos: [{ _id: id, heart: true, voiceAt: new Date(), voiceReply }] });
    expect(entries[0].heart).toBe(true);
    expect(entries[0]).not.toHaveProperty('voiceReply');
    res.locals.appsPatient = { organization };
    model.findOne.mockReturnValue({ select: vi.fn().mockResolvedValue(null) });
    await (readPhotoReply as any)({ params: { photoId: id, patientId: patient } }, res);
    expect(model.findOne).toHaveBeenCalledWith({ patient, organization, 'photos._id': id });
    expect(res.status).toHaveBeenCalledWith(404);
  });
});
