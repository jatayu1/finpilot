import { useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { MediaPlaceholder } from './MediaPlaceholder';

export type PortraitImageSize = 'card' | 'profile' | 'editor' | 'panel';

export interface PortraitImageProps {
  src?: string | null;
  alt: string;
  fallbackLabel: string;
  size?: PortraitImageSize;
  className?: string;
  style?: CSSProperties;
  fallbackChildren?: ReactNode;
  eager?: boolean;
}

/**
 * Displays a remote profile photo when it loads and a stable placeholder when
 * the URL is missing or broken. Remembering the exact failed URL means a new
 * URL is tried immediately without requiring a page refresh.
 */
export function PortraitImage({
  src,
  alt,
  fallbackLabel,
  size = 'card',
  className,
  style,
  fallbackChildren,
  eager = false,
}: PortraitImageProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const canShowImage = Boolean(src && failedSrc !== src);

  const classes = ['portrait-image', `portrait-image--${size}`, className]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={classes} style={style}>
      {canShowImage ? (
        <img
          src={src ?? undefined}
          alt={alt}
          loading={eager ? 'eager' : 'lazy'}
          decoding="async"
          onError={() => setFailedSrc(src ?? null)}
        />
      ) : (
        <MediaPlaceholder
          variant="portrait"
          label={fallbackLabel}
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            aspectRatio: 'auto',
          }}
        >
          {fallbackChildren}
        </MediaPlaceholder>
      )}
    </div>
  );
}

export default PortraitImage;
