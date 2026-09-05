import { NextFunction, Request, RequestHandler, Response } from 'express';
import multer from 'multer';
import { readFile, writeFile } from 'fs/promises';
import sharp from 'sharp';
import { ValidationError } from '../common/AppError';
import { env } from '../config/env';
import { localStorageService } from '../services/localStorage.service';

const RECEIPTS_NAMESPACE = 'receipts';
const AVATARS_NAMESPACE = 'avatars';
const ADVISOR_COVERS_NAMESPACE = 'advisor-covers';
const acceptedTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);

interface ImageUploadOptions {
  fieldName: string;
  namespace: string;
  maxBytes: number;
  label: string;
}

function imageUpload({
  fieldName,
  namespace,
  maxBytes,
  label,
}: ImageUploadOptions): RequestHandler {
  const uploader = multer({
    storage: multer.diskStorage({
      destination: (_req, _file, callback) => {
        try {
          callback(null, localStorageService.ensureNamespace(namespace));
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
    // This endpoint accepts exactly one file part and no text fields. Apart from reducing parser
    // work, that prevents callers smuggling unused multipart content alongside the image.
    // Busboy emits its parts-limit event when the count reaches (not exceeds) the value, and
    // Multer converts that event to an error. `parts: 2` is therefore the exclusive sentinel that
    // allows exactly our one file part. `fields: 0` and `files: 1` reject every additional part.
    limits: { fileSize: maxBytes, files: 1, fields: 0, parts: 2 },
    fileFilter: (_req, file, callback) => {
      if (!acceptedTypes.has(file.mimetype)) {
        callback(
          new ValidationError(
            `Only JPEG, PNG, and WebP ${label.toLowerCase()} images are allowed.`,
          ),
        );
        return;
      }
      callback(null, true);
    },
  });

  // Convert Multer's errors into the API's standard validation envelope.
  return (req: Request, res: Response, next: NextFunction) => {
    uploader.single(fieldName)(req, res, (error: unknown) => {
      if (!error) return next();
      if (error instanceof multer.MulterError) {
        const message =
          error.code === 'LIMIT_FILE_SIZE'
            ? `${label} image must be at most ${Math.round(maxBytes / 1024 / 1024)} MB.`
            : `Invalid ${label.toLowerCase()} upload.`;
        return next(new ValidationError(message));
      }
      return next(error);
    });
  };
}

export const receiptUpload = imageUpload({
  fieldName: 'receipt',
  namespace: RECEIPTS_NAMESPACE,
  maxBytes: env.receiptMaxBytes,
  label: 'Receipt',
});

export const avatarUpload = imageUpload({
  fieldName: 'avatar',
  namespace: AVATARS_NAMESPACE,
  maxBytes: env.avatarMaxBytes,
  label: 'Avatar',
});

export const advisorCoverUpload = imageUpload({
  fieldName: 'cover',
  namespace: ADVISOR_COVERS_NAMESPACE,
  maxBytes: env.advisorCoverMaxBytes,
  label: 'Advisor cover',
});

interface ImageRules {
  label: string;
  maxWidth: number;
  maxHeight: number;
  maxInputPixels: number;
  maxOutputBytes: number;
}

const receiptRules: ImageRules = {
  label: 'Receipt',
  maxWidth: 6000,
  maxHeight: 6000,
  maxInputPixels: 32_000_000,
  maxOutputBytes: env.receiptMaxBytes,
};

const avatarRules: ImageRules = {
  label: 'Avatar',
  maxWidth: 2048,
  maxHeight: 2048,
  maxInputPixels: 24_000_000,
  maxOutputBytes: env.avatarMaxBytes,
};

const advisorCoverRules: ImageRules = {
  label: 'Advisor cover',
  maxWidth: 3840,
  maxHeight: 2160,
  maxInputPixels: 24_000_000,
  maxOutputBytes: env.advisorCoverMaxBytes,
};

function hasMatchingSignature(file: Express.Multer.File, input: Buffer): boolean {
  const signature = input.subarray(0, 12);
  const bytesRead = signature.length;

  const isJpeg =
    bytesRead >= 3 && signature[0] === 0xff && signature[1] === 0xd8 && signature[2] === 0xff;
  const isPng =
    bytesRead >= 8 &&
    signature.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const isWebp =
    bytesRead >= 12 &&
    signature.subarray(0, 4).toString('ascii') === 'RIFF' &&
    signature.subarray(8, 12).toString('ascii') === 'WEBP';
  return (
    (file.mimetype === 'image/jpeg' && isJpeg) ||
    (file.mimetype === 'image/png' && isPng) ||
    (file.mimetype === 'image/webp' && isWebp)
  );
}

/**
 * Treat every upload as hostile. A magic-byte check catches MIME lies, while Sharp's bounded full
 * decode catches truncated/corrupt files and decompression bombs. Re-encoding removes metadata,
 * applies EXIF orientation, and ensures the stored bytes are a canonical image of the same type.
 */
async function normalizeUploadedImage(file: Express.Multer.File, rules: ImageRules): Promise<void> {
  try {
    // Multer has already bounded this file to a few MB, so using a Buffer also ensures Sharp never
    // holds an open Windows file handle while the normalized result replaces the temporary input.
    const input = await readFile(file.path);
    if (!hasMatchingSignature(file, input)) {
      throw new ValidationError('The uploaded file contents do not match its image type.');
    }

    const image = sharp(input, {
      failOn: 'warning',
      limitInputPixels: rules.maxInputPixels,
      sequentialRead: true,
    });
    const metadata = await image.metadata();
    const expectedFormat =
      file.mimetype === 'image/jpeg' ? 'jpeg' : file.mimetype === 'image/png' ? 'png' : 'webp';
    if (metadata.format !== expectedFormat) {
      throw new ValidationError('The uploaded file contents do not match its image type.');
    }
    if (!metadata.width || !metadata.height || (metadata.pages ?? 1) !== 1) {
      throw new ValidationError(`${rules.label} must be one valid, non-animated image.`);
    }

    let pipeline = image
      .rotate()
      .resize({
        width: rules.maxWidth,
        height: rules.maxHeight,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .toColourspace('srgb');
    if (expectedFormat === 'jpeg') {
      pipeline = pipeline.jpeg({ quality: 88, mozjpeg: true });
    } else if (expectedFormat === 'png') {
      pipeline = pipeline.png({ compressionLevel: 9, adaptiveFiltering: true });
    } else {
      pipeline = pipeline.webp({ quality: 88, effort: 4 });
    }
    const { data, info } = await pipeline.toBuffer({ resolveWithObject: true });

    if (info.width > rules.maxWidth || info.height > rules.maxHeight) {
      throw new ValidationError(
        `${rules.label} dimensions must be at most ${rules.maxWidth}x${rules.maxHeight} pixels.`,
      );
    }
    if (data.length > rules.maxOutputBytes) {
      throw new ValidationError(
        `${rules.label} image must be at most ${Math.round(rules.maxOutputBytes / 1024 / 1024)} MB after processing.`,
      );
    }

    await writeFile(file.path, data);
    file.size = data.length;
  } catch (error) {
    if (error instanceof ValidationError) throw error;
    throw new ValidationError(`${rules.label} image is corrupt or cannot be decoded.`);
  }
}

export function normalizeReceiptImage(file: Express.Multer.File): Promise<void> {
  return normalizeUploadedImage(file, receiptRules);
}

export function normalizeAvatarImage(file: Express.Multer.File): Promise<void> {
  return normalizeUploadedImage(file, avatarRules);
}

export function normalizeAdvisorCoverImage(file: Express.Multer.File): Promise<void> {
  return normalizeUploadedImage(file, advisorCoverRules);
}

export function receiptPublicUrl(filename: string): string {
  return localStorageService.publicUrl(RECEIPTS_NAMESPACE, filename);
}

export function avatarPublicUrl(filename: string): string {
  return localStorageService.publicUrl(AVATARS_NAMESPACE, filename);
}

export function advisorCoverPublicUrl(filename: string): string {
  return localStorageService.publicUrl(ADVISOR_COVERS_NAMESPACE, filename);
}
