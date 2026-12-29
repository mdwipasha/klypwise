import { SupportedLocale, t } from '@klypwise/i18n';
import { ReactNode } from 'react';
import { AppInfo, JobEventPayload, JobRecord } from '../ipc/bindings';
import { Chip } from '../ui';
import { parseJobProgressPayload } from '../ui/OperationPanel';
import { formatComponentVersion } from '../utils/format';
import { ShellRoute } from './routes';
import { ComponentHealthState, Sidebar } from './Sidebar';

export interface AppShellProps {
  locale: SupportedLocale;
  appInfo: AppInfo | null;
  activeRoute: ShellRoute;
  sidebarCollapsed: boolean;
  onToggleSidebar: () => void;
  onSelectRoute: (route: ShellRoute) => void;
  onOpenCommandPalette: () => void;
  onOpenComponentHealth: () => void;
  healthState: ComponentHealthState;
  clipsBadgeCount?: number;
  headerBreadcrumbs?: string[];
  headerChipJob: JobRecord | null;
  headerChipEvent: JobEventPayload | null;
  onClickActivityChip: (projectId: string) => void;
  /** Full-bleed workspace mode (e.g. Editor) removes outer sidebar/header/padding. */
  fullBleed?: boolean;
  children: ReactNode;
}

export function AppShell({
  locale,
  appInfo,
  activeRoute,
  sidebarCollapsed,
  onToggleSidebar,
  onSelectRoute,
  onOpenCommandPalette,
  onOpenComponentHealth,
  healthState,
  clipsBadgeCount = 0,
  headerBreadcrumbs,
  headerChipJob,
  headerChipEvent,
  onClickActivityChip,
  fullBleed = false,
  children,
}: AppShellProps) {
  if (fullBleed) {
    return (
      <div className="h-screen w-full bg-kw-bg text-kw-text flex flex-col overflow-hidden">
        <main className="flex-1 min-h-0 overflow-hidden">{children}</main>
      </div>
    );
  }
  const parsedHeaderEvent = parseJobProgressPayload(headerChipJob, headerChipEvent);
  const headerChipPct = Math.round(parsedHeaderEvent?.overall.percent ?? 0);
  const headerChipStage = parsedHeaderEvent?.stage.id ?? headerChipJob?.stage ?? 'download';
  const headerChipStageLabel = t(
    `job.stage.${headerChipStage === 'prepare_preview' ? 'preparePreview' : headerChipStage}`,
    undefined,
    locale
  );
  const headerChipIsGenerate = (parsedHeaderEvent?.kind ?? headerChipJob?.kind) === 'generate';

  const breadcrumbs = headerBreadcrumbs && headerBreadcrumbs.length > 0 ? headerBreadcrumbs : null;
  const showHeader = Boolean(breadcrumbs || headerChipJob);

  return (
    <div className="h-screen w-full bg-kw-bg text-kw-text flex overflow-hidden">
      <Sidebar
        locale={locale}
        activeRoute={activeRoute}
        collapsed={sidebarCollapsed}
        onToggleCollapse={onToggleSidebar}
        onSelectRoute={onSelectRoute}
        onOpenCommandPalette={onOpenCommandPalette}
        onOpenComponentHealth={onOpenComponentHealth}
        healthState={healthState}
        clipsBadgeCount={clipsBadgeCount}
      />

      <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
        {showHeader && (
          <header
            data-testid="shell-header"
            className="h-kw-header min-h-[52px] shrink-0 border-b border-kw-border-subtle px-6 flex items-center justify-between gap-4 bg-kw-bg"
          >
            <div className="flex items-center gap-2 min-w-0 text-[13px] leading-5">
              {breadcrumbs ? (
                <nav aria-label={t('nav.mainAria', undefined, locale)} className="truncate">
                  {breadcrumbs.map((part, idx) => (
                    <span key={`${part}-${idx}`}>
                      {idx > 0 && <span className="mx-2 text-kw-text-muted">/</span>}
                      <span
                        className={
                          idx === breadcrumbs.length - 1
                            ? 'font-medium text-kw-text'
                            : 'text-kw-text-muted'
                        }
                      >
                        {part}
                      </span>
                    </span>
                  ))}
                </nav>
              ) : (
                <span className="text-[11px] font-mono kw-tnum text-kw-text-muted">
                  {appInfo ? formatComponentVersion(appInfo.version) : '…'} ·{' '}
                  {appInfo?.platform ?? 'windows'}
                </span>
              )}
            </div>

            <div className="flex items-center gap-3 shrink-0">
              {headerChipJob && (
                <button
                  type="button"
                  data-testid="global-job-activity-chip"
                  onClick={() => onClickActivityChip(headerChipJob.project_id)}
                  className="inline-flex items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-kw-accent rounded-kw-sm"
                >
                  <Chip
                    tone={headerChipJob.status === 'interrupted' ? 'warning' : 'accent'}
                    dot
                    mono
                  >
                    {headerChipJob.status === 'interrupted'
                      ? t('job.activityChipInterrupted', undefined, locale)
                      : headerChipIsGenerate
                        ? t('job.activityChipDownloading', { percent: headerChipPct }, locale)
                        : t(
                            'job.activityChipRunning',
                            {
                              stage: headerChipStageLabel,
                              percent: headerChipPct,
                            },
                            locale
                          )}
                  </Chip>
                </button>
              )}
            </div>
          </header>
        )}

        <main className="flex-1 overflow-y-auto px-6 py-5">
          <div className="w-full max-w-5xl mx-auto space-y-4">{children}</div>
        </main>
      </div>
    </div>
  );
}
