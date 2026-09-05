import type { CSSProperties } from 'react';

export type StaticArtworkVariant = 'hero' | 'landscape' | 'banner' | 'cover' | 'empty';

export interface StaticArtworkProps {
  src: string;
  alt?: string;
  variant?: StaticArtworkVariant;
  className?: string;
  style?: CSSProperties;
  eager?: boolean;
}

export function StaticArtwork({
  src,
  alt = '',
  variant = 'landscape',
  className,
  style,
  eager = false,
}: StaticArtworkProps) {
  const classes = ['static-artwork', 'static-artwork--' + variant, className]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={classes} style={style} aria-hidden={alt ? undefined : true}>
      <img src={src} alt={alt} loading={eager ? 'eager' : 'lazy'} decoding="async" />
    </div>
  );
}

export default StaticArtwork;
