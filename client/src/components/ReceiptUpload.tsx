import { useEffect, useId, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { getReceiptImage, uploadReceipt } from '../services/transactions.api';
import { getApiErrorMessage } from '../services/http';
import type { FinanceTransaction } from '../types';
import { MediaEditorOverlay } from './MediaEditorOverlay';
import { MediaPlaceholder } from './MediaPlaceholder';

const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

type ReceiptLoader = (transactionId: string) => Promise<Blob>;

export interface ReceiptImageEditorProps {
  transactionId?: string;
  hasStoredReceipt?: boolean;
  file: File | null;
  onFileChange: (file: File | null) => void;
  onValidationErrorChange?: (error: string | null) => void;
  maxSizeBytes?: number;
  disabled?: boolean;
  busy?: boolean;
  saveWithForm?: boolean;
  onSave?: () => void;
  loadRevision?: number;
  ariaLabel?: string;
  externalError?: string | null;
  receiptLoader?: ReceiptLoader;
}

/**
 * Shared receipt selector. It owns safe previews and file validation, while its parent decides
 * whether Save receipt uploads immediately or the main transaction form commits the selected file.
 */
export function ReceiptImageEditor({
  transactionId,
  hasStoredReceipt = false,
  file,
  onFileChange,
  onValidationErrorChange,
  maxSizeBytes = 5 * 1024 * 1024,
  disabled = false,
  busy = false,
  saveWithForm = false,
  onSave,
  loadRevision = 0,
  ariaLabel = 'Transaction receipt image',
  externalError = null,
  receiptLoader = getReceiptImage,
}: ReceiptImageEditorProps) {
  const generatedId = useId();
  const helpId = `${generatedId}-receipt-help`;
  const validationErrorId = `${generatedId}-receipt-validation-error`;
  const externalErrorId = `${generatedId}-receipt-upload-error`;
  const inputRef = useRef<HTMLInputElement>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [remoteUrl, setRemoteUrl] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(Boolean(hasStoredReceipt && transactionId));

  useEffect(() => {
    let objectUrl: string | null = null;
    const timer = window.setTimeout(() => {
      objectUrl = file ? URL.createObjectURL(file) : null;
      setPreviewUrl(objectUrl);
    }, 0);

    return () => {
      window.clearTimeout(timer);
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [file]);

  useEffect(() => {
    let cancelled = false;
    let objectUrl: string | null = null;

    const timer = window.setTimeout(async () => {
      setRemoteUrl(null);
      setPreviewError(null);
      if (!hasStoredReceipt || !transactionId) {
        setPreviewLoading(false);
        return;
      }

      setPreviewLoading(true);
      try {
        const blob = await receiptLoader(transactionId);
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setRemoteUrl(objectUrl);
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
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [hasStoredReceipt, loadRevision, receiptLoader, transactionId]);

  function chooseFile() {
    if (!inputRef.current || disabled || busy) return;
    // Clearing only the native input lets a user choose the same file again without discarding the
    // current valid preview if they cancel the operating-system picker.
    inputRef.current.value = '';
    inputRef.current.click();
  }

  function clearSelection() {
    setValidationError(null);
    onValidationErrorChange?.(null);
    if (inputRef.current) inputRef.current.value = '';
    onFileChange(null);
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const selected = event.target.files?.[0] ?? null;
    if (!selected) return;

    setValidationError(null);
    onValidationErrorChange?.(null);
    if (!ALLOWED_TYPES.has(selected.type)) {
      const message = 'Choose a JPEG, PNG, or WebP image.';
      setValidationError(message);
      onValidationErrorChange?.(message);
      event.target.value = '';
      return;
    }
    if (selected.size > maxSizeBytes) {
      const message = `The receipt must be ${Math.floor(maxSizeBytes / 1024 / 1024)} MB or smaller.`;
      setValidationError(message);
      onValidationErrorChange?.(message);
      event.target.value = '';
      return;
    }

    onFileChange(selected);
  }

  const imageUrl = previewUrl ?? remoteUrl;
  const describedBy = [
    helpId,
    validationError ? validationErrorId : '',
    externalError ? externalErrorId : '',
  ]
    .filter(Boolean)
    .join(' ');
  const editorClassName = [
    'media-editor',
    'media-editor--receipt',
    !hasStoredReceipt && !file ? 'media-editor--empty' : '',
    file ? 'media-editor--pending' : '',
    busy ? 'media-editor--busy' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className="receipt-editor">
      <div className={editorClassName} role="group" aria-label={ariaLabel} aria-busy={busy}>
        {imageUrl ? (
          <img
            src={imageUrl}
            alt={previewUrl ? 'Selected receipt image preview' : 'Saved transaction receipt'}
            className="receipt-editor__image"
          />
        ) : (
          <MediaPlaceholder
            variant="landscape"
            label={previewLoading ? 'Loading receipt image' : 'No receipt image yet'}
            className="receipt-editor__placeholder"
          />
        )}
        <MediaEditorOverlay
          kind="receipt"
          hasStoredMedia={hasStoredReceipt}
          hasDraft={Boolean(file)}
          disabled={disabled || busy}
          busy={busy}
          helpId={describedBy}
          onChoose={chooseFile}
          onSave={saveWithForm ? undefined : onSave}
          onCancel={clearSelection}
        />
      </div>

      <input
        ref={inputRef}
        className="sr-only"
        type="file"
        accept="image/jpeg,image/png,image/webp"
        tabIndex={-1}
        aria-label="Choose a transaction receipt image"
        aria-describedby={describedBy}
        disabled={disabled || busy}
        onChange={handleFileChange}
      />

      {previewError && (
        <span role="alert" className="receipt-editor__error">
          {previewError}
        </span>
      )}

      <small id={helpId} className="muted">
        {saveWithForm
          ? 'Optional. A selected image uploads with the main action below.'
          : 'Use the controls inside the image.'}{' '}
        JPEG, PNG, or WebP · up to {Math.floor(maxSizeBytes / 1024 / 1024)} MB.
      </small>

      {file && (
        <p className="muted" role="status" style={{ margin: 0, fontSize: 12 }}>
          Selected: {file.name}
        </p>
      )}

      {validationError && (
        <span id={validationErrorId} role="alert" className="receipt-editor__error">
          {validationError}
        </span>
      )}

      {externalError && (
        <span id={externalErrorId} role="alert" className="receipt-editor__error">
          {externalError}
        </span>
      )}
    </div>
  );
}

export interface ReceiptUploadProps {
  transactionId: string;
  existingUrl?: string | null;
  maxSizeBytes?: number;
  disabled?: boolean;
  onUploaded?: (transaction: FinanceTransaction) => void;
  uploader?: (transactionId: string, file: File) => Promise<FinanceTransaction>;
  receiptLoader?: ReceiptLoader;
}

/** Standalone receipt manager used from the Receipt column after a transaction exists. */
export function ReceiptUpload({
  transactionId,
  existingUrl = null,
  maxSizeBytes = 5 * 1024 * 1024,
  disabled = false,
  onUploaded,
  uploader = uploadReceipt,
  receiptLoader = getReceiptImage,
}: ReceiptUploadProps) {
  const [file, setFile] = useState<File | null>(null);
  const [receiptRevision, setReceiptRevision] = useState(0);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const hasStoredReceipt = Boolean(existingUrl) || receiptRevision > 0;

  async function handleUpload() {
    if (!file || disabled || uploading) return;
    setUploadError(null);
    setUploading(true);

    try {
      const transaction = await uploader(transactionId, file);
      if (transaction.receiptUrl) setReceiptRevision((current) => current + 1);
      setFile(null);
      onUploaded?.(transaction);
    } catch (error) {
      setUploadError(getApiErrorMessage(error, 'Could not upload the receipt.'));
    } finally {
      setUploading(false);
    }
  }

  return (
    <ReceiptImageEditor
      transactionId={transactionId}
      hasStoredReceipt={hasStoredReceipt}
      file={file}
      onFileChange={(nextFile) => {
        setUploadError(null);
        setFile(nextFile);
      }}
      maxSizeBytes={maxSizeBytes}
      disabled={disabled}
      busy={uploading}
      onSave={() => void handleUpload()}
      loadRevision={receiptRevision}
      externalError={uploadError}
      receiptLoader={receiptLoader}
    />
  );
}

export default ReceiptUpload;
