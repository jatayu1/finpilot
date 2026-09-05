import { mkdirSync } from 'fs';
import { stat, unlink } from 'fs/promises';
import path from 'path';
import { randomUUID } from 'crypto';
import { StorageService } from '../common/StorageService';
import { env } from '../config/env';
import { ValidationError } from '../common/AppError';

const EXTENSIONS: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

class LocalStorageService implements StorageService {
  readonly rootDirectory = path.resolve(process.cwd(), env.uploadDir);
  readonly publicPrefix = '/uploads';

  ensureNamespace(namespace: string): string {
    if (!/^[a-z0-9-]+$/i.test(namespace)) {
      throw new ValidationError('Invalid upload namespace.');
    }
    const directory = path.resolve(this.rootDirectory, namespace);
    const relative = path.relative(this.rootDirectory, directory);
    if (relative.startsWith('..') || path.isAbsolute(relative)) {
      throw new ValidationError('Invalid upload path.');
    }
    mkdirSync(directory, { recursive: true });
    return directory;
  }

  createFilename(mimeType: string): string {
    const extension = EXTENSIONS[mimeType];
    if (!extension) throw new ValidationError('Only JPEG, PNG, and WebP images are allowed.');
    return `${randomUUID()}${extension}`;
  }

  publicUrl(namespace: string, filename: string): string {
    // filename is generated internally, but basename is a final path-traversal backstop.
    return `${this.publicPrefix}/${namespace}/${path.basename(filename)}`;
  }

  /** Resolve the internal storage URL after authorization; it is never served directly. */
  resolvePublicUrl(fileUrl: string): string | null {
    let pathname: string;
    try {
      pathname = decodeURIComponent(fileUrl.split(/[?#]/, 1)[0]);
    } catch {
      return null;
    }

    const prefix = `${this.publicPrefix}/`;
    if (!pathname.startsWith(prefix)) return null;
    const relativeUrl = pathname.slice(prefix.length);
    if (!relativeUrl || relativeUrl.includes('\0')) return null;

    const resolved = path.resolve(this.rootDirectory, relativeUrl);
    const relative = path.relative(this.rootDirectory, resolved);
    if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) return null;
    return resolved;
  }

  isPublicUrlInNamespace(fileUrl: string, namespace: string): boolean {
    if (!/^[a-z0-9-]+$/i.test(namespace)) return false;
    const resolved = this.resolvePublicUrl(fileUrl);
    if (!resolved) return false;
    const namespaceDirectory = path.resolve(this.rootDirectory, namespace);
    const relative = path.relative(namespaceDirectory, resolved);
    return Boolean(relative) && !relative.startsWith('..') && !path.isAbsolute(relative);
  }

  async existingFilePath(fileUrl: string): Promise<string | null> {
    const resolved = this.resolvePublicUrl(fileUrl);
    if (!resolved) return null;
    try {
      return (await stat(resolved)).isFile() ? resolved : null;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw error;
    }
  }

  async remove(absolutePath: string): Promise<void> {
    const resolved = path.resolve(absolutePath);
    const relative = path.relative(this.rootDirectory, resolved);
    if (relative.startsWith('..') || path.isAbsolute(relative)) return;
    try {
      await unlink(resolved);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
  }

  async removePublicUrl(fileUrl: string): Promise<void> {
    const resolved = this.resolvePublicUrl(fileUrl);
    if (resolved) await this.remove(resolved);
  }
}

export const localStorageService = new LocalStorageService();
