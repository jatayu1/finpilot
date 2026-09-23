import { NextFunction, Request, Response } from 'express';
import { ValidationError } from '../common/AppError';
import { ok } from '../common/response';
import { avatarPublicUrl, normalizeAvatarImage } from '../middlewares/upload';
import { localStorageService } from '../services/localStorage.service';
import * as userService from '../services/user.service';

export async function updateMe(req: Request, res: Response, next: NextFunction) {
  try {
    ok(res, await userService.updateMe(req.user!.id, req.body));
  } catch (error) {
    next(error);
  }
}

export async function changePassword(req: Request, res: Response, next: NextFunction) {
  try {
    await userService.changePassword(req.user!.id, req.body);
    ok(res, { message: 'Password changed.' });
  } catch (error) {
    next(error);
  }
}

export async function updatePreferences(req: Request, res: Response, next: NextFunction) {
  try {
    ok(res, await userService.updatePreferences(req.user!.id, req.body));
  } catch (error) {
    next(error);
  }
}

export async function uploadAvatar(req: Request, res: Response, next: NextFunction) {
  if (!req.file) return next(new ValidationError('An avatar image is required.'));
  const file = req.file;
  let attached = false;

  try {
    await normalizeAvatarImage(file);
    const fileUrl = avatarPublicUrl(file.filename);
    const profile = await userService.replaceAvatar(req.user!.id, fileUrl);
    // From here onward the database owns this file. A response serialization/socket failure must
    // not remove an avatar that the committed row now references.
    attached = true;
    ok(res, profile);
  } catch (error) {
    if (!attached) {
      try {
        await localStorageService.remove(file.path);
      } catch (cleanupError) {
        console.error('Failed to clean up rejected avatar upload:', cleanupError);
      }
    }
    next(error);
  }
}

export async function removeAvatar(req: Request, res: Response, next: NextFunction) {
  try {
    ok(res, await userService.replaceAvatar(req.user!.id, null));
  } catch (error) {
    next(error);
  }
}
