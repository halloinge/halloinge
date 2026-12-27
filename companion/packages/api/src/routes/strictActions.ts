import type { RouteSpec } from '@internetderdinge/api';
import { z } from 'zod';

// The shared router calls .strict() on every top-level schema. A union has no
// .strict() method. Its individual object variants must each reject extra keys.
// Keep the original schema for OpenAPI and preserve every authorization check.
export function strictActions(spec: RouteSpec): RouteSpec {
  const request = spec.requestSchema;
  const body = request?.body;
  if (!request || !(body instanceof z.ZodUnion) || spec.validateWithRequestSchema) return spec;
  const empty = z.object({}).strict();
  const params = request.params instanceof z.ZodObject ? request.params.strict() : empty;
  const query = request.query instanceof z.ZodObject ? request.query.strict() : empty;
  return { ...spec, validateWithRequestSchema: [
    (req, res, next) => {
      const payload = body.safeParse(req.body);
      const path = params.safeParse(req.params);
      const search = query.safeParse(req.query);
      if (!payload.success || !path.success || !search.success) {
        res.status(400).send({ message: 'Invalid action' });
        return;
      }
      req.body = payload.data;
      Object.assign(req.params, path.data);
      Object.assign(req.query, search.data);
      next();
    },
    ...(spec.validate ?? []),
  ] };
}
