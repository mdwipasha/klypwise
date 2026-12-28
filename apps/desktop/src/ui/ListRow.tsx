import { ReactNode } from 'react';

export interface ListRowProps {
  title: ReactNode;
  meta?: ReactNode;
  thumbnail?: ReactNode;
  thumbnailClassName?: string;
  durationBadge?: string;
  status?: ReactNode;
  actions?: ReactNode;
  onActivate?: () => void;
  className?: string;
  'data-testid'?: string;
}

export function ListRow({
  title,
  meta,
  thumbnail,
  thumbnailClassName = 'w-20 h-12 rounded-kw-sm bg-kw-raised border border-kw-border',
  durationBadge,
  status,
  actions,
  onActivate,
  className = '',
  'data-testid': testId,
}: ListRowProps) {
  return (
    <div
      data-testid={testId}
      className={[
        'flex items-center justify-between gap-4 px-4 py-3 border-b border-kw-border-subtle last:border-b-0',
        'transition-colors duration-kw-fast ease-kw',
        onActivate ? 'hover:bg-kw-raised/60 cursor-pointer' : 'hover:bg-kw-raised/30',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <div
        role={onActivate ? 'button' : undefined}
        tabIndex={onActivate ? 0 : undefined}
        onClick={onActivate}
        onKeyDown={
          onActivate
            ? (ev) => {
                if (ev.key === 'Enter' || ev.key === ' ') {
                  ev.preventDefault();
                  onActivate();
                }
              }
            : undefined
        }
        className="flex items-center gap-3.5 min-w-0 flex-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-kw-accent rounded-kw-sm"
      >
        {(thumbnail !== undefined || durationBadge) && (
          <div
            className={`relative shrink-0 overflow-hidden flex items-center justify-center ${thumbnailClassName}`}
          >
            {thumbnail}
            {durationBadge && (
              <span className="absolute bottom-1 right-1 px-1 py-px rounded-[4px] bg-kw-bg/90 text-kw-text font-mono kw-tnum text-[10px] leading-3">
                {durationBadge}
              </span>
            )}
          </div>
        )}
        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="text-[13px] leading-5 font-medium text-kw-text truncate">{title}</div>
          {meta && <div className="text-[12px] leading-4 text-kw-text-muted truncate">{meta}</div>}
        </div>
      </div>
      {(status || actions) && (
        <div className="flex items-center gap-2 shrink-0">
          {status}
          {actions}
        </div>
      )}
    </div>
  );
}
