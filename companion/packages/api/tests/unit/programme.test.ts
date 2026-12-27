import { afterEach, describe, expect, it, vi } from 'vitest';
import { allowedProgramme, Programme, programmeBody, withProgramme } from '../../src/apps/programme.js';

const id = 'fd36621a-a8e3-469e-9f4f-64e9853a9cef';
const moderator = '100000000000000000000001';
const patient = '100000000000000000000002';
const other = '100000000000000000000003';
const organization = '100000000000000000000004';
const event = { _id: id, patients: [patient, other], moderator, title: 'Singen', startAt: new Date(), endAt: new Date() };
const host = { userId: moderator, organization, patient: null, valid: async () => true };
const invited = { ...host, userId: 'device.one', patient, allowsContact: (userId: string) => userId === moderator };

describe('programme', () => {
  afterEach(() => vi.restoreAllMocks());
  it('only authorizes the named host and invited devices with that approved contact', async () => {
    const find = vi.spyOn(Programme, 'findOne').mockResolvedValue(event as any);
    const call = 'treff-' + id;
    expect(await allowedProgramme(call, [host, invited])).toBe(true);
    expect(find).toHaveBeenCalledWith(expect.objectContaining({ organization, _id: id,
      startAt: { $lte: expect.any(Date) }, endAt: { $gt: expect.any(Date) } }));
    for (const change of [{ organization: other }, { patient: moderator }, { allowsContact: () => false },
      { patient: null, userId: other }, { allowsContact: undefined }]) {
      expect(await allowedProgramme(call, [host, { ...invited, ...change }])).toBe(false);
    }
    find.mockResolvedValue(null);
    expect(await allowedProgramme(call, [invited])).toBe(false);
  });
  it('does not disclose the roster in an individual calendar or add meetings without a contact', async () => {
    const find = vi.spyOn(Programme, 'find').mockReturnValue({ sort: () => ({ limit: () => [event] }) } as any);
    expect(await withProgramme([], organization, patient, [])).toEqual([]);
    expect(find).not.toHaveBeenCalled();
    const entries = await withProgramme([], organization, patient, [moderator]);
    expect(find).toHaveBeenCalledWith(expect.objectContaining({ organization, patients: patient, moderator: { $in: [moderator] } }));
    expect(entries[0]).toMatchObject({ groupMeeting: true, id, meetingGuests: [moderator], reminderMinutesBefore: 5 });
    expect(JSON.stringify(entries)).not.toContain(other);
  });
  it('rejects duplicate or oversized rosters and external organization overrides', () => {
    const input = { action: 'invite', title: 'Quiz', startAt: new Date().toISOString(), moderator, patients: [patient] };
    expect(programmeBody.safeParse(input).success).toBe(true);
    for (const invalid of [{ patients: [] }, { patients: [patient, patient] }, { patients: Array(8).fill(patient) }, { organization }]) {
      expect(programmeBody.safeParse({ ...input, ...invalid }).success).toBe(false);
    }
  });
});
