import type { RouteRequest as Request } from '../types/routeRequest.js';
import type { NextFunction, Response } from 'express';
import httpStatus from 'http-status';
import { ApiError, isAdmin, usersService } from '@internetderdinge/api';

export const validateAppsPatient = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const patient: any = await usersService.getById(req.params.patientId);
    if (!patient) throw new ApiError(httpStatus.NOT_FOUND, 'Patient not found');

    if (req.body?.organization && String(patient.organization) !== String(req.body.organization)) {
      throw new ApiError(httpStatus.FORBIDDEN, 'Patient is not part of the requested organization');
    }

    const auth = (res.req as any).auth;
    if (!isAdmin(auth)) {
      const currentUser = await usersService.getUserByOwner(auth.sub, patient.organization);
      if (!currentUser || ['invited', 'disabled', 'revoked'].includes(currentUser.status ?? '')) {
        throw new ApiError(httpStatus.FORBIDDEN, 'Active organization membership required');
      }

      // A member can manage a group and also appear in its patient picker.
      // Scope by the authenticated role, not the profile's display category.
      res.locals.appsMember = currentUser;
      if (currentUser.role === 'onlyself' || currentUser.role === 'patient') {
        const currentUserId = String(currentUser.id || currentUser._id || '');
        if (!currentUserId || currentUserId !== String(patient.id || patient._id || req.params.patientId)) {
          throw new ApiError(httpStatus.FORBIDDEN, 'Self-service users can only access their own patient data');
        }
      }
    }

    res.locals.appsPatient = patient;
    next();
  } catch (error) {
    next(error);
  }
};
