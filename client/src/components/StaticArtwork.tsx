export type StaticArtworkVariant = 'hero' | 'empty';

export interface StaticArtworkProps {
  src: string;
  alt?: string;
  variant: StaticArtworkVariant;
  className?: string;
  eager?: boolean;
}

export function StaticArtwork({
  src,
  alt = '',
  variant,
  className,
  eager = false,
}: StaticArtworkProps) {
  const classes = ['static-artwork', 'static-artwork--' + variant, className]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={classes} aria-hidden={alt ? undefined : true}>
      <img src={src} alt={alt} loading={eager ? 'eager' : 'lazy'} decoding="async" />
    </div>
  );
}

export default StaticArtwork;
