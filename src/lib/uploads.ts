/** Image uploads: accepted in memory, re-encoded with sharp, saved under the uploads folder. */
import { mkdir, unlink } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { RequestHandler } from 'express';
import multer from 'multer';
import sharp from 'sharp';
import type { AppContext } from '../context.ts';
import { badRequest } from './errors.ts';

const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

/** Accepts up to `maxFiles` JPG/PNG/WebP images of 10 MB each in the multipart field `field`. */
export function imageUpload(field: string, maxFiles: number): RequestHandler {
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_IMAGE_BYTES, files: maxFiles },
    fileFilter: (_req, file, done) => done(null, IMAGE_TYPES.has(file.mimetype)),
  });
  const handler = maxFiles === 1 ? upload.single(field) : upload.array(field, maxFiles);
  return (req, res, next) => {
    handler(req, res, (err: unknown) => {
      if (err instanceof multer.MulterError) {
        return next(
          badRequest(err.code === 'LIMIT_FILE_SIZE' ? 'Each photo must be under 10 MB.' : `Send up to ${maxFiles} ${maxFiles === 1 ? 'photo' : 'photos'} at a time.`),
        );
      }
      next(err);
    });
  };
}

/**
 * Re-encodes an image as JPEG and saves it at `path` (relative to the uploads folder).
 * Turns it the right way up first; re-encoding drops EXIF data, including GPS location.
 */
export async function saveJpeg(
  ctx: AppContext,
  buffer: Buffer,
  path: string,
  size: { width: number; height?: number },
) {
  const file = join(ctx.config.uploadsDir, path);
  await mkdir(dirname(file), { recursive: true });
  try {
    await sharp(buffer, { failOn: 'error' })
      .rotate()
      .resize({ width: size.width, height: size.height, fit: size.height ? 'cover' : 'inside', withoutEnlargement: !size.height })
      .jpeg({ quality: 80, mozjpeg: true })
      .toFile(file);
  } catch {
    throw badRequest('That photo couldn’t be read. Use a JPG, PNG or WebP image.');
  }
}

/** Removes an uploaded file; missing files are fine. */
export async function removeUpload(ctx: AppContext, path: string) {
  await unlink(join(ctx.config.uploadsDir, path)).catch(() => {});
}
