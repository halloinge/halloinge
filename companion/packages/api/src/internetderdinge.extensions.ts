import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import {
  User,
  extendUserSchema,
  setCreateOrganizationOwnerUserHook,
  usersService,
} from '@internetderdinge/api';

export const companionUserCategories = ['doctor', 'nurse', 'patient', 'pharmacist', 'relative'] as const;

export const companionUserCategorySchema = z
  .enum(companionUserCategories)
  .openapi({ description: 'Hallo Inge companion user category' });

export const COMPANION_APP_BASE_URL = process.env.COMPANION_APP_URL || 'https://omat.wirewire.de';

extendUserSchema({
  category: { type: String, enum: companionUserCategories, default: 'patient' },
});

// The shared model is compiled before our category path is added. Rebuild
// accessors so assigning a new owner category during onboarding is persisted.
User.recompileSchema();

export const normalizeCompanionUserBody = (req: Request, _res: Response, next: NextFunction) => {
  if (req.body?.category) req.body.category = String(req.body.category);
  next();
};

setCreateOrganizationOwnerUserHook(() => ({
  category: 'relative',
}));

usersService.setBuildInviteEmailHook(({ lng }: { lng: string }) => ({
  title: 'Invite to Hallo Inge',
  domain: 'omat',
  appBaseUrl: COMPANION_APP_BASE_URL,
  productName: 'Hallo Inge',
  companyName: 'Hallo Inge',
  accountUrl: `${COMPANION_APP_BASE_URL}/account`,
  lng,
}));
