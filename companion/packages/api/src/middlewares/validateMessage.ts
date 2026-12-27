import { ApiError, catchAsync, isAdmin, usersService } from '@internetderdinge/api';
import httpStatus from 'http-status';
import * as messagesService from '../messages/messages.service.js';

export const validateMessage = catchAsync(async (req, _res, next) => {
  if (!req.auth?.sub) throw new ApiError(httpStatus.UNAUTHORIZED, 'Authentication required');
  const message = await messagesService.getById(req.params.messageId);
  if (!message) throw new ApiError(httpStatus.NOT_FOUND, 'Message not found');

  if (!isAdmin(req.auth)) {
    const organization = message.data?.organization;
    const user = organization && await usersService.getUserByOwner(req.auth.sub, organization);
    if (!user) throw new ApiError(httpStatus.FORBIDDEN, 'Message outside this organization');
    req.currentUser = user;
  }
  req.currentMessage = message;
  next();
});

export default { validateMessage };
