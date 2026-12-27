import { catchAsync } from '@internetderdinge/api';
import type { Request, Response } from 'express';
import { z } from 'zod';
import Apps from './apps.model.js';

const page = z.object({
  headline: z.string().trim().min(1).max(36),
  text: z.string().trim().min(1).max(130),
  photoId: z.string().regex(/^[a-f0-9]{24}$/).optional(),
}).strict();
const issue = z.object({ pages: z.array(page).min(1).max(12) }).strict();
const revision = z.number().int().nonnegative().max(2147483647);
export const paperState = z.object({
  revision,
  draft: issue.nullable(),
  published: issue.nullable(),
}).strict();
export const paperChange = z.union([
  z.object({ action: z.enum(['save', 'publish']), revision, issue }).strict(),
  z.object({ action: z.enum(['withdraw', 'discard']), revision }).strict(),
]);

export function publishedIssue(value: unknown) {
  const parsed = paperState.safeParse(value);
  return parsed.success ? parsed.data.published : null;
}

const scope = (req: Request, res: Response) => ({
  patient: req.params.patientId, organization: res.locals.appsPatient.organization,
});

export const readPaper = catchAsync(async (req: Request, res: Response) => {
  const app = await Apps.findOne(scope(req, res)).select('familyPaper');
  res.set('cache-control', 'private, no-store').send(paperState.parse(
    app?.familyPaper ?? { revision: 0, draft: null, published: null }
  ));
});

export const updatePaper = catchAsync(async (req: Request, res: Response) => {
  const edit = paperChange.parse(req.body);
  const photos = 'issue' in edit
    ? [...new Set(edit.issue.pages.flatMap(p => p.photoId ? [p.photoId] : []))]
    : [];
  const fields: Record<string, unknown> = { 'familyPaper.revision': edit.revision + 1 };
  if (!edit.revision) Object.assign(fields, { 'familyPaper.draft': null, 'familyPaper.published': null });
  if (edit.action === 'save') fields['familyPaper.draft'] = edit.issue;
  if (edit.action === 'discard') fields['familyPaper.draft'] = null;
  if (edit.action === 'withdraw') fields['familyPaper.published'] = null;
  if (edit.action === 'publish') {
    fields['familyPaper.published'] = edit.issue;
    fields['familyPaper.draft'] = null;
  }
  // The comparison and the album ownership check belong to the same write.
  const result = await Apps.updateOne({
    ...scope(req, res),
    'familyPaper.revision': edit.revision || { $exists: false },
    ...(photos.length && { $and: photos.map(_id => ({
      photos: { $elemMatch: { _id, contentType: /^image\// } },
    })) }),
  }, { $set: fields });
  return res.status(result.matchedCount ? 204 : 409).end();
});
