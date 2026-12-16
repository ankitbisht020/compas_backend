/**
 * Private files: organisers' business documents. They live in config.privateDir, which is never
 * served as a static folder; routes check who is asking and then stream the file.
 */
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';
import type { RequestHandler } from 'express';
import multer from 'multer';
import type { AppContext } from '../context.ts';
import { badRequest } from './errors.ts';

export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;

/** Accepts one PDF, JPG, PNG or WebP file of up to 10 MB in the multipart field `file`. */
export function documentUpload(): RequestHandler {
  const handler = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_DOCUMENT_BYTES, files: 1 },
  }).single('file');
  return (req, res, next) => {
    handler(req, res, (err: unknown) => {
      if (err instanceof multer.MulterError) {
        return next(badRequest(err.code === 'LIMIT_FILE_SIZE' ? 'The file must be under 10 MB.' : 'Send one file at a time.'));
      }
      next(err);
    });
  };
}

/** What a file really is, from its first bytes (the browser's content type can't be trusted). */
export function sniffDocument(buffer: Buffer): { mimeType: string; ext: string } | null {
  if (buffer.subarray(0, 5).toString('latin1') === '%PDF-') return { mimeType: 'application/pdf', ext: 'pdf' };
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return { mimeType: 'image/jpeg', ext: 'jpg' };
  if (buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { mimeType: 'image/png', ext: 'png' };
  }
  if (buffer.subarray(0, 4).toString('latin1') === 'RIFF' && buffer.subarray(8, 12).toString('latin1') === 'WEBP') {
    return { mimeType: 'image/webp', ext: 'webp' };
  }
  return null;
}

/** Absolute path of a private file; refuses paths that would leave the private folder. */
export function privatePath(ctx: AppContext, path: string) {
  const root = resolve(ctx.config.privateDir);
  const file = resolve(join(root, path));
  if (!file.startsWith(root + sep)) throw badRequest('Invalid file path.');
  return file;
}

export async function savePrivate(ctx: AppContext, path: string, buffer: Buffer) {
  const file = privatePath(ctx, path);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, buffer);
}

export async function removePrivate(ctx: AppContext, path: string) {
  await unlink(privatePath(ctx, path)).catch(() => {});
}
