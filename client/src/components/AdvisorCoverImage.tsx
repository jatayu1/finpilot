import { useState } from 'react';
import advisorCoverArt from '../assets/images/advisor-cover.svg';
import { resolveMediaUrl } from '../services/mediaUrl';
import styles from './AdvisorCoverImage.module.css';

interface AdvisorCoverImageProps {
  src?: string | null;
  alt: string;
  className?: string;
  eager?: boolean;
}

/** Shows an advisor's uploaded cover, falling back when the URL is absent or cannot load. */
export function AdvisorCoverImage({ src, alt, className, eager = false }: AdvisorCoverImageProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const resolvedSrc = resolveMediaUrl(src);
  const canShowUpload = Boolean(resolvedSrc && failedSrc !== resolvedSrc);
  const classes = [styles.frame, className].filter(Boolean).join(' ');

  return (
    <div className={classes}>
      <img
        className={styles.image}
        src={canShowUpload ? resolvedSrc : advisorCoverArt}
        alt={canShowUpload ? alt : ''}
        loading={eager ? 'eager' : 'lazy'}
        decoding="async"
        onError={canShowUpload ? () => setFailedSrc(resolvedSrc ?? null) : undefined}
      />
    </div>
  );
}

export default AdvisorCoverImage;
