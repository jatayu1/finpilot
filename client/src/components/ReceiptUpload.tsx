import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent, CSSProperties } from 'react';
import { getReceiptImage, uploadReceipt } from '../services/transactions.api';
import { getApiErrorMessage } from '../services/http';
import type { FinanceTransaction } from '../types';
import { MediaPlaceholder } from './MediaPlaceholder';

const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

export interface ReceiptUploadProps {
  transactionId: string;
  existingUrl?: string | null;
  maxSizeBytes?: number;
  disabled?: boolean;
  onUploaded?: (transaction: FinanceTransaction) => void;
  uploader?: (transactionId: string, file: File) => Promise<FinanceTransaction>;
  receiptLoader?: (transactionId: string) => Promise<Blob>;
}

const buttonStyle: CSSProperties = {
  border: 0,
  borderRadius: 'var(--radius-sm, 8px)',
  background: 'var(--primary, #4f46e5)',
  color: '#fff',
  padding: '9px 14px',
  cursor: 'pointer',
  font: 'inherit',
  fontWeight: 650,
};

export function ReceiptUpload({
  transactionId,
  existingUrl = null,
  maxSizeBytes = 5 * 1024 * 1024,
  disabled = false,
  onUploaded,
  uploader = uploadReceipt,
  receiptLoader = getReceiptImage,
}: ReceiptUploadProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const previewUrlRef = useRef<string | null>(null);
  const remoteUrlRef = useRef<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [remoteUrl, setRemoteUrl] = useState<string | null>(null);
  const [receiptRevision, setReceiptRevision] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(Boolean(existingUrl));
  const [uploading, setUploading] = useState(false);
  const hasRemoteReceipt = Boolean(existingUrl) || receiptRevision > 0;

  useEffect(() => {
    return () => {
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
      if (remoteUrlRef.current) URL.revokeObjectURL(remoteUrlRef.current);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      if (!hasRemoteReceipt) {
        if (remoteUrlRef.current) URL.revokeObjectURL(remoteUrlRef.current);
        remoteUrlRef.current = null;
        setRemoteUrl(null);
        setPreviewError(null);
        setPreviewLoading(false);
        return;
      }

      if (remoteUrlRef.current) URL.revokeObjectURL(remoteUrlRef.current);
      remoteUrlRef.current = null;
      setRemoteUrl(null);
      setPreviewLoading(true);
      setPreviewError(null);
      try {
        const blob = await receiptLoader(transactionId);
        if (cancelled) return;
        if (remoteUrlRef.current) URL.revokeObjectURL(remoteUrlRef.current);
        const nextUrl = URL.createObjectURL(blob);
        remoteUrlRef.current = nextUrl;
        setRemoteUrl(nextUrl);
      } catch (loadError) {
        if (!cancelled) {
          setPreviewError(getApiErrorMessage(loadError, 'Could not load the receipt preview.'));
        }
      } finally {
        if (!cancelled) setPreviewLoading(false);
      }
    }, 0);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [hasRemoteReceipt, receiptLoader, receiptRevision, transactionId]);

  function replacePreview(selected: File | null) {
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    const nextUrl = selected ? URL.createObjectURL(selected) : null;
    previewUrlRef.current = nextUrl;
    setPreviewUrl(nextUrl);
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const selected = event.target.files?.[0] ?? null;
    setError(null);

    if (!selected) {
      setFile(null);
      replacePreview(null);
      return;
    }
    if (!ALLOWED_TYPES.has(selected.type)) {
      setError('Choose a JPEG, PNG, or WebP image.');
      event.target.value = '';
      setFile(null);
      replacePreview(null);
      return;
    }
    if (selected.size > maxSizeBytes) {
      setError(`The receipt must be ${Math.floor(maxSizeBytes / 1024 / 1024)} MB or smaller.`);
      event.target.value = '';
      setFile(null);
      replacePreview(null);
      return;
    }

    setFile(selected);
    replacePreview(selected);
  }

  async function handleUpload() {
    if (!file || disabled || uploading) return;
    setError(null);
    setUploading(true);

    try {
      const transaction = await uploader(transactionId, file);
      if (transaction.receiptUrl) {
        setReceiptRevision((current) => current + 1);
        replacePreview(null);
      }
      setFile(null);
      if (inputRef.current) inputRef.current.value = '';
      onUploaded?.(transaction);
    } catch (uploadError) {
      setError(getApiErrorMessage(uploadError, 'Could not upload the receipt.'));
    } finally {
      setUploading(false);
    }
  }

  const imageUrl = previewUrl ?? remoteUrl;

  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <div style={{ width: 'min(100%, 300px)' }}>
        {imageUrl ? (
          <img
            src={imageUrl}
            alt="Transaction receipt preview"
            style={{
              display: 'block',
              width: '100%',
              aspectRatio: '4 / 3',
              objectFit: 'cover',
              border: '1px solid var(--border, #e4e7ec)',
              borderRadius: 'var(--radius, 12px)',
            }}
          />
        ) : (
          <MediaPlaceholder
            variant="landscape"
            label={previewLoading ? 'Loading receipt image' : 'Receipt image'}
          />
        )}
      </div>

      {previewError && (
        <span role="alert" style={{ color: 'var(--danger, #f04438)', fontSize: 13 }}>
          {previewError}
        </span>
      )}

      <label style={{ display: 'grid', gap: 6, fontWeight: 600 }}>
        <span>Receipt image</span>
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          disabled={disabled || uploading}
          onChange={handleFileChange}
        />
        <small style={{ color: 'var(--text-muted, #667085)', fontWeight: 400 }}>
          JPEG, PNG, or WebP · up to {Math.floor(maxSizeBytes / 1024 / 1024)} MB. Uploading a
          receipt never changes the transaction amount or wallet balance.
        </small>
      </label>

      {error && (
        <span role="alert" style={{ color: 'var(--danger, #f04438)', fontSize: 13 }}>
          {error}
        </span>
      )}

      {file && (
        <button
          type="button"
          disabled={disabled || uploading}
          onClick={() => void handleUpload()}
          style={{
            ...buttonStyle,
            justifySelf: 'start',
            opacity: disabled || uploading ? 0.65 : 1,
          }}
        >
          {uploading ? 'Uploading…' : 'Upload receipt'}
        </button>
      )}
    </div>
  );
}

export default ReceiptUpload;
