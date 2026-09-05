/**
 * File-storage seam. The v1 implementation writes to local disk; a later S3-compatible
 * implementation can satisfy this contract without changing transaction controllers.
 */
export interface StorageService {
  readonly rootDirectory: string;
  readonly publicPrefix: string;
  ensureNamespace(namespace: string): string;
  createFilename(mimeType: string): string;
  publicUrl(namespace: string, filename: string): string;
  resolvePublicUrl(fileUrl: string): string | null;
  isPublicUrlInNamespace(fileUrl: string, namespace: string): boolean;
  existingFilePath(fileUrl: string): Promise<string | null>;
  remove(absolutePath: string): Promise<void>;
  removePublicUrl(fileUrl: string): Promise<void>;
}
