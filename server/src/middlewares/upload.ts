import { NextFunction, Request, RequestHandler, Response } from 'express';
import multer from 'multer';
import { ValidationError } from '../common/AppError';
import { env } from '../config/env';
import { localStorageService } from '../services/localStorage.service';

const RECEIPTS_NAMESPACE = 'receipts';
const acceptedTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);

const uploader = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, callback) => {
      try {
        callback(null, localStorageService.ensureNamespace(RECEIPTS_NAMESPACE));
      } catch (error) {
        callback(error as Error, '');
      }
    },
    filename: (_req, file, callback) => {
      try {
        callback(null, localStorageService.createFilename(file.mimetype));
      } catch (error) {
        callback(error as Error, '');
      }
    },
  }),
  limits: { fileSize: env.receiptMaxBytes, files: 1 },
  fileFilter: (_req, file, callback) => {
    if (!acceptedTypes.has(file.mimetype)) {
      callback(new ValidationError('Only JPEG, PNG, and WebP receipt images are allowed.'));
      return;
    }
    callback(null, true);
  },
});

/** Convert Multer's own errors into the API's standard validation envelope. */
export const receiptUpload: RequestHandler = (req: Request, res: Response, next: NextFunction) => {
  uploader.single('receipt')(req, res, (error: unknown) => {
    if (!error) return next();
    if (error instanceof multer.MulterError) {
      const message =
        error.code === 'LIMIT_FILE_SIZE'
          ? `Receipt image must be at most ${Math.round(env.receiptMaxBytes / 1024 / 1024)} MB.`
          : 'Invalid receipt upload.';
      return next(new ValidationError(message));
    }
    return next(error);
  });
};

export function receiptPublicUrl(filename: string): string {
  return localStorageService.publicUrl(RECEIPTS_NAMESPACE, filename);
}
