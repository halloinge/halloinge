import { Router } from 'express';
import { z } from 'zod';
import {
  buildRouterAndDocs,
  createUserBodyShape,
  updateUserBodyShape,
  userRouteSpecs,
  zPatchBody,
} from '@internetderdinge/api';
import type { RouteSpec } from '@internetderdinge/api';
import {
  companionUserCategorySchema,
  normalizeCompanionUserBody,
} from '../../internetderdinge.extensions.js';

const createCompanionUserSchema = {
  body: z.object({
    ...createUserBodyShape,
    category: companionUserCategorySchema.optional(),
  }),
};

const updateCompanionUserSchema = {
  body: zPatchBody({
    ...updateUserBodyShape,
    category: companionUserCategorySchema.optional(),
  }),
};

const withCompanionUserFields = (spec: RouteSpec): RouteSpec => {
  const isCreateUser = spec.method === 'post' && spec.path === '/';
  const isUpdateUser = (spec.method === 'post' || spec.method === 'patch') && spec.path === '/:userId';

  if (!isCreateUser && !isUpdateUser) return spec;

  return {
    ...spec,
    requestSchema: isCreateUser
      ? createCompanionUserSchema
      : {
          ...spec.requestSchema,
          ...updateCompanionUserSchema,
        },
    validate: [...(spec.validate || []), normalizeCompanionUserBody],
  };
};

export const companionUserRouteSpecs: RouteSpec[] = userRouteSpecs.map(withCompanionUserFields);

const router: Router = Router();

buildRouterAndDocs(router, companionUserRouteSpecs, '/users', ['Users']);

export default router;
