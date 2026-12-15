export interface SkeletonProps {
  className?: string;
  width?: string;
  height?: string;
  rounded?: 'sm' | 'md' | 'lg' | 'full';
}

const ROUND_CLASSES: Record<NonNullable<SkeletonProps['rounded']>, string> = {
  sm: 'rounded-kw-sm',
  md: 'rounded-kw-md',
  lg: 'rounded-kw-lg',
  full: 'rounded-kw-full',
};

export function Skeleton({ className = '', width, height, rounded = 'md' }: SkeletonProps) {
  return (
    <div
      aria-hidden="true"
      style={{ width, height }}
      className={[
        'bg-kw-raised border border-kw-border-subtle animate-pulse',
        ROUND_CLASSES[rounded],
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    />
  );
}
