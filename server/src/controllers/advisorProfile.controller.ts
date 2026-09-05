import { NextFunction, Request, Response } from 'express';
import { ValidationError } from '../common/AppError';
import { ok } from '../common/response';
import { advisorCoverPublicUrl, normalizeAdvisorCoverImage } from '../middlewares/upload';
import { localStorageService } from '../services/localStorage.service';
import * as profileService from '../services/advisorProfile.service';

export async function getOwn(req: Request, res: Response, next: NextFunction) {
  try {
    ok(res, await profileService.getOwn(req.user!.id));
  } catch (error) {
    next(error);
  }
}

export async function updateOwn(req: Request, res: Response, next: NextFunction) {
  try {
    ok(res, await profileService.updateOwn(req.user!.id, req.body));
  } catch (error) {
    next(error);
  }
}

export async function setAvailability(req: Request, res: Response, next: NextFunction) {
  try {
    ok(res, await profileService.setAvailability(req.user!.id, req.body.isOpenForWork));
  } catch (error) {
    next(error);
  }
}

export async function uploadCover(req: Request, res: Response, next: NextFunction) {
  if (!req.file) return next(new ValidationError('An advisor cover image is required.'));
  const file = req.file;
  let attached = false;

  try {
    await normalizeAdvisorCoverImage(file);
    const fileUrl = advisorCoverPublicUrl(file.filename);
    const profile = await profileService.replaceCoverImage(req.user!.id, fileUrl);
    attached = true;
    ok(res, profile);
  } catch (error) {
    if (!attached) {
      try {
        await localStorageService.remove(file.path);
      } catch (cleanupError) {
        console.error('Failed to clean up rejected advisor cover upload:', cleanupError);
      }
    }
    next(error);
  }
}

export async function removeCover(req: Request, res: Response, next: NextFunction) {
  try {
    ok(res, await profileService.replaceCoverImage(req.user!.id, null));
  } catch (error) {
    next(error);
  }
}
