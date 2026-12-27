import { z } from 'zod';
export const scanImageSchema = z
  .string()
  .max(8_400_000)
  .regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/);
export const scanCaptureSchema = { body: z.object({ image: scanImageSchema }).strict() };
export const scanUploadSchema = {
  body: z
    .object({ image: scanImageSchema, captureId: z.string().uuid(), text: z.string().max(30_000).default('') })
    .strict(),
};
const params = z.object({ patientId: z.string().regex(/^[a-f0-9]{24}$/i), scanId: z.string().regex(/^[a-f0-9]{24}$/i) });
export const scanParamsSchema = { params };
export const scanUpdateSchema = {
  params,
  body: z.object({ title: z.string().trim().min(1).max(160), text: z.string().max(30_000) }).strict(),
};
export const scanListSchema = {
  params: params.omit({ scanId: true }),
  query: z.object({
    before: z
      .string()
      .regex(/^[a-f0-9]{24}$/i)
      .optional(),
  }),
};
