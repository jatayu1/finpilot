import { Camera, ImagePlus, LoaderCircle, Trash2, Upload, X } from 'lucide-react';
import { Link } from 'react-router-dom';

export interface MediaEditorOverlayProps {
  kind: 'photo' | 'cover' | 'receipt';
  hasStoredMedia: boolean;
  hasDraft?: boolean;
  disabled?: boolean;
  busy?: boolean;
  chooseHref?: string;
  helpId?: string;
  onChoose?: () => void;
  onSave?: () => void;
  onCancel?: () => void;
  onRemove?: () => void;
}

/** Shared in-image controls for editable profile, cover, and receipt images. */
export function MediaEditorOverlay({
  kind,
  hasStoredMedia,
  hasDraft = false,
  disabled = false,
  busy = false,
  chooseHref,
  helpId,
  onChoose,
  onSave,
  onCancel,
  onRemove,
}: MediaEditorOverlayProps) {
  const ChooseIcon = kind === 'photo' ? Camera : ImagePlus;
  const chooseLabel = hasDraft
    ? 'Choose another'
    : hasStoredMedia
      ? `Change ${kind}`
      : `Add ${kind}`;
  const chooseContent = (
    <>
      <ChooseIcon size={17} aria-hidden="true" />
      <span>{chooseLabel}</span>
    </>
  );

  return (
    <div className="media-editor__scrim">
      {hasStoredMedia && !hasDraft && onRemove && (
        <button
          type="button"
          className="media-editor__icon-button media-editor__remove"
          aria-label={`Remove ${kind}`}
          title={`Remove ${kind}`}
          disabled={disabled}
          onClick={onRemove}
        >
          {busy ? (
            <LoaderCircle className="media-editor__spinner" size={18} aria-hidden="true" />
          ) : (
            <Trash2 size={18} aria-hidden="true" />
          )}
        </button>
      )}

      <div className="media-editor__actions">
        {chooseHref ? (
          <Link
            className="media-editor__button"
            to={chooseHref}
            aria-describedby={helpId}
            aria-disabled={disabled || undefined}
            tabIndex={disabled ? -1 : undefined}
            onClick={(event) => {
              if (disabled) event.preventDefault();
            }}
          >
            {chooseContent}
          </Link>
        ) : (
          <button
            type="button"
            className="media-editor__button"
            aria-describedby={helpId}
            disabled={disabled}
            onClick={onChoose}
          >
            {chooseContent}
          </button>
        )}

        {hasDraft && onSave && (
          <button
            type="button"
            className="media-editor__button media-editor__button--primary"
            disabled={disabled}
            onClick={onSave}
          >
            {busy ? (
              <LoaderCircle className="media-editor__spinner" size={17} aria-hidden="true" />
            ) : (
              <Upload size={17} aria-hidden="true" />
            )}
            <span>{busy ? 'Saving…' : `Save ${kind}`}</span>
          </button>
        )}

        {hasDraft && onCancel && (
          <button
            type="button"
            className="media-editor__icon-button"
            aria-label={`Cancel selected ${kind}`}
            title="Cancel selection"
            disabled={disabled}
            onClick={onCancel}
          >
            <X size={19} aria-hidden="true" />
          </button>
        )}
      </div>

      {busy && (
        <span className="sr-only" role="status" aria-live="polite">
          {hasDraft ? `Saving ${kind}.` : onRemove ? `Removing ${kind}.` : `Updating ${kind}.`}
        </span>
      )}
    </div>
  );
}

export default MediaEditorOverlay;
