import { SupportedLocale, t } from '@klypwise/i18n';
import { Check, ChevronDown, ChevronRight, Info } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AppCommandError, JobEventPayload, JobRecord, ProjectRecord } from '../ipc/bindings';
import { Banner, Button, Dialog, ErrorBannerAction, Panel, toErrorBannerModel } from '../ui';
import { parseJobProgressPayload } from '../ui/OperationPanel';
import { formatEtaDisplay, formatRateDisplay } from '../utils/etaFormat';
import { formatBytesHuman } from '../utils/format';
import { DEFAULT_RANGE_HANDLE_SECONDS, formatTimecodeInput } from '../utils/timecode';

export interface DownloadProgressViewProps {
  locale: SupportedLocale;
  project: ProjectRecord;
  job: JobRecord | null;
  liveEvent: JobEventPayload | null;
  busyError?: AppCommandError | null;
  onCancelJob: (jobId: string) => Promise<void>;
  onRetryJob: (jobId: string) => Promise<JobRecord | null>;
  onOpenEditor: () => void;
  onPickAnotherRange: () => void;
  onNavigateRepair?: () => void;
  onNavigateDiagnostics?: () => void;
}

const STAGE_LABEL_BY_ID: Record<string, string> = {
  probe: 'job.stage.probe',
  download: 'job.stage.download',
  prepare_preview: 'job.stage.preparePreview',
  build: 'job.stage.build',
};

export function DownloadProgressView({
  locale,
  project,
  job,
  liveEvent,
  busyError,
  onCancelJob,
  onRetryJob,
  onOpenEditor,
  onPickAnotherRange,
  onNavigateRepair,
  onNavigateDiagnostics,
}: DownloadProgressViewProps) {
  const [confirmCancelOpen, setConfirmCancelOpen] = useState(false);
  const [submittingCancel, setSubmittingCancel] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [startupElapsedSec, setStartupElapsedSec] = useState(0);
  const [announcedText, setAnnouncedText] = useState('');
  const lastAnnounceMsRef = useRef(0);

  const event = useMemo(() => parseJobProgressPayload(job, liveEvent), [job, liveEvent]);
  const effectiveState = liveEvent?.state ?? job?.status ?? 'queued';
  const isActive = effectiveState === 'queued' || effectiveState === 'running';
  const isInterrupted = effectiveState === 'interrupted';
  const isFailed = effectiveState === 'failed';
  const isCancelled = effectiveState === 'cancelled';
  const isSucceeded = effectiveState === 'succeeded';

  const detail = event?.detail ?? {};
  const currentStageId = event?.stage.id ?? job?.stage ?? 'probe';
  const needsProxy =
    detail.needsProxy === 'true' ||
    event?.stage.count === 4 ||
    currentStageId === 'prepare_preview';

  const stages = needsProxy
    ? ['probe', 'download', 'prepare_preview', 'build']
    : ['probe', 'download', 'build'];
  const currentStageIdx = Math.max(
    0,
    stages.findIndex((s) => s === currentStageId)
  );
  const overallPct = Math.min(
    100,
    Math.max(0, Math.round(event?.overall.percent ?? (isSucceeded ? 100 : 0)))
  );
  const isStartupIndeterminate =
    isActive &&
    (currentStageId === 'probe' || (currentStageId === 'download' && detail.startup === 'true'));
  const stallStatus = detail.stallStatus ?? 'normal';
  const isCacheHit = detail.cacheHit === 'true';

  const stageLabel = isStartupIndeterminate
    ? t('job.preparingDownload', undefined, locale)
    : t(STAGE_LABEL_BY_ID[currentStageId] ?? 'job.stage.download', undefined, locale);

  const etaText = isStartupIndeterminate
    ? `${t('job.etaCalculating', undefined, locale)} (${startupElapsedSec} ${locale === 'id' ? 'dtk' : 's'})`
    : formatEtaDisplay(event?.eta, locale, false);
  const rateText = formatRateDisplay(event?.rate, locale);

  useEffect(() => {
    if (!isStartupIndeterminate) {
      setStartupElapsedSec(0);
      return;
    }
    const started = Date.now();
    const timer = window.setInterval(() => {
      setStartupElapsedSec(Math.floor((Date.now() - started) / 1000));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isStartupIndeterminate]);

  // Throttle polite aria-live announcements to ~1/s
  useEffect(() => {
    const nextText = isSucceeded
      ? t('job.successTitle', undefined, locale)
      : isFailed
        ? t('err.E_UNKNOWN.title', undefined, locale)
        : `${stageLabel} ${overallPct}%`;
    const now = Date.now();
    if (isSucceeded || isFailed || now - lastAnnounceMsRef.current >= 1000) {
      lastAnnounceMsRef.current = now;
      setAnnouncedText(nextText);
    }
  }, [isFailed, isSucceeded, locale, overallPct, stageLabel]);

  const handleConfirmCancel = async () => {
    if (!job) return;
    setSubmittingCancel(true);
    try {
      await onCancelJob(job.id);
      setConfirmCancelOpen(false);
    } finally {
      setSubmittingCancel(false);
    }
  };

  const handleRetry = async () => {
    if (!job) return;
    setRetrying(true);
    try {
      await onRetryJob(job.id);
    } finally {
      setRetrying(false);
    }
  };

  const rangeStartSec = (project.range_start_ms ?? 0) / 1000;
  const rangeEndSec = (project.range_end_ms ?? project.duration_seconds * 1000) / 1000;
  const summaryLine = `${formatTimecodeInput(rangeStartSec)} – ${formatTimecodeInput(rangeEndSec)} · ${project.title}`;

  const sizeBytesRaw = Number(detail.sizeBytes ?? '0');
  const estimatedSizeBytes = Number(detail.estimatedBytes ?? '0');
  const hasCacheKey = Boolean(detail.cacheKey);
  const handleBeforeSec =
    detail.handleBeforeMs !== undefined
      ? Math.round(Number(detail.handleBeforeMs) / 1000)
      : DEFAULT_RANGE_HANDLE_SECONDS;
  const handleAfterSec =
    detail.handleAfterMs !== undefined
      ? Math.round(Number(detail.handleAfterMs) / 1000)
      : DEFAULT_RANGE_HANDLE_SECONDS;

  const failureActions: ErrorBannerAction[] = [];
  if (isFailed && job) {
    const actionKeys = event?.error?.actionKeys ?? ['retry'];
    for (const key of actionKeys) {
      if (key === 'repair' && onNavigateRepair) {
        failureActions.push({
          label: t('job.actionRepair', undefined, locale),
          variant: 'primary',
          onClick: onNavigateRepair,
        });
      } else if (key === 'check_connection') {
        failureActions.push({
          label: t('job.actionCheckConnection', undefined, locale),
          onClick: () => void handleRetry(),
        });
      } else if (key === 'clear_cache' && onNavigateDiagnostics) {
        failureActions.push({
          label: t('job.actionClearCache', undefined, locale),
          onClick: onNavigateDiagnostics,
        });
      } else if (key === 'retry') {
        failureActions.push({
          label: t('job.actionRetry', undefined, locale),
          variant: failureActions.length === 0 ? 'primary' : 'secondary',
          onClick: () => void handleRetry(),
        });
      }
    }
    if (failureActions.length === 0) {
      failureActions.push({
        label: t('job.actionRetry', undefined, locale),
        variant: 'primary',
        onClick: () => void handleRetry(),
      });
    }
  }

  return (
    <section
      data-testid="download-progress-view"
      className="max-w-[620px] mx-auto py-8 px-2 space-y-5"
    >
      {/* Polite throttled screen reader status */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {announcedText}
      </div>

      {/* Title & mono range summary matching Progres unduhan.png */}
      <header className="space-y-1">
        <h1 className="text-[24px] leading-8 font-semibold tracking-[-0.02em] text-kw-text">
          {t('job.downloadScreenTitle', undefined, locale)}
        </h1>
        <p className="text-[12px] leading-4 font-mono kw-tnum text-kw-text-muted truncate">
          {summaryLine}
        </p>
      </header>

      {busyError && (
        <Banner
          testId="download-busy-banner"
          locale={locale}
          error={toErrorBannerModel(busyError, locale)}
          onOpenDiagnostics={onNavigateDiagnostics}
        />
      )}

      {/* Main progress panel */}
      <Panel padding="lg" className="space-y-5">
        {/* Stage chips: done = accent text, active = filled accent, upcoming = muted */}
        <ol
          className="flex flex-wrap items-center gap-2"
          aria-label={t('job.downloadScreenTitle', undefined, locale)}
        >
          {stages.map((sid, idx) => {
            const isDone = isSucceeded || idx < currentStageIdx;
            const isCurr = !isDone && idx === currentStageIdx;
            const chipClasses = isDone
              ? 'bg-kw-accent-weak text-kw-accent border-kw-accent/30'
              : isCurr
                ? 'bg-kw-accent text-kw-on-accent border-kw-accent font-medium'
                : 'bg-kw-raised text-kw-text-muted border-kw-border-subtle';
            return (
              <li
                key={sid}
                data-testid={`download-stage-${sid}`}
                className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded-kw-sm border text-[12px] leading-4 ${chipClasses}`}
              >
                {isDone && <Check size={12} strokeWidth={2} aria-hidden="true" />}
                <span>{t(STAGE_LABEL_BY_ID[sid] ?? 'job.stage.download', undefined, locale)}</span>
              </li>
            );
          })}
        </ol>

        {isCacheHit && (isActive || isSucceeded) && (
          <div
            data-testid="download-cache-hit-notice"
            role="status"
            className="flex items-center gap-2 rounded-kw-md bg-kw-info-weak border border-kw-info/40 px-3 py-2 text-[12px] text-kw-info"
          >
            <Info size={14} strokeWidth={1.5} aria-hidden="true" />
            <span>{t('job.cacheHitNotice', undefined, locale)}</span>
          </div>
        )}

        {isActive && (
          <div className="space-y-3">
            <div className="flex items-baseline justify-between gap-4">
              <span
                data-testid="download-percent"
                className="text-[32px] leading-9 font-semibold font-mono kw-tnum text-kw-text"
              >
                {isStartupIndeterminate ? '—' : `${overallPct}%`}
              </span>
              <span
                data-testid="download-eta-text"
                className="text-[13px] leading-5 text-kw-text-muted text-right"
              >
                {isStartupIndeterminate ? `${stageLabel} · ${etaText}` : etaText}
              </span>
            </div>

            <div className="w-full h-1.5 rounded-kw-full bg-kw-raised overflow-hidden">
              {isStartupIndeterminate ? (
                <div
                  data-testid="download-indeterminate-bar"
                  className="h-full w-1/3 rounded-kw-full bg-kw-accent animate-pulse motion-reduce:animate-none"
                />
              ) : (
                <div
                  data-testid="download-progress-bar"
                  className="h-full rounded-kw-full bg-kw-accent transition-[width] duration-kw-panel ease-kw motion-reduce:transition-none"
                  style={{ width: `${overallPct}%` }}
                />
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] leading-4 text-kw-text-muted">
              <span data-testid="download-step-label">
                {t('job.stepOf', { current: currentStageIdx + 1, total: stages.length }, locale)}
              </span>
              {rateText && (
                <span data-testid="download-rate-text" className="font-mono kw-tnum">
                  {rateText}
                </span>
              )}
            </div>
          </div>
        )}

        {/* Stall calm warnings */}
        {isActive && (stallStatus === 'slow_warning' || stallStatus === 'stalled_retry') && (
          <div
            data-testid="download-stall-warning"
            role="status"
            className="rounded-kw-md bg-kw-warning-weak border border-kw-warning/40 px-3.5 py-2.5 text-[12px] leading-5 text-kw-warning flex flex-wrap items-center justify-between gap-2"
          >
            <span>
              {stallStatus === 'stalled_retry'
                ? t('job.stallRetryHint', undefined, locale)
                : t('job.stallWarning', undefined, locale)}
            </span>
            {stallStatus === 'stalled_retry' && (
              <div className="flex items-center gap-2">
                <Button variant="secondary" size="28" onClick={() => setConfirmCancelOpen(true)}>
                  {t('job.cancelButton', undefined, locale)}
                </Button>
                <Button
                  variant="primary"
                  size="28"
                  loading={retrying}
                  onClick={() => void handleRetry()}
                >
                  {t('job.actionRetry', undefined, locale)}
                </Button>
              </div>
            )}
          </div>
        )}

        {/* Failed Banner */}
        {isFailed && job && (
          <Banner
            testId="download-error-banner"
            locale={locale}
            error={toErrorBannerModel(
              {
                code: event?.error?.code ?? job.error_code ?? 'E_UNKNOWN',
                message_key:
                  event?.error?.messageKey ??
                  `err.${event?.error?.code ?? job.error_code ?? 'E_UNKNOWN'}.body`,
                message: job.error_detail ?? t('err.E_UNKNOWN.body', undefined, locale),
                detail: detail.errorDetail ?? job.error_detail ?? '',
                disk_bounds: null,
              },
              locale,
              failureActions
            )}
            onOpenDiagnostics={onNavigateDiagnostics}
          />
        )}

        {/* Interrupted notice */}
        {isInterrupted && (
          <div
            data-testid="download-interrupted-banner"
            role="status"
            className="rounded-kw-md bg-kw-warning-weak border border-kw-warning/40 px-3.5 py-3 text-[13px] text-kw-text flex flex-wrap items-center justify-between gap-3"
          >
            <span>{t('job.interruptedNotice', { stage: stageLabel }, locale)}</span>
            <div className="flex items-center gap-2">
              <Button variant="secondary" size="28" onClick={onPickAnotherRange}>
                {t('job.pickAnotherRange', undefined, locale)}
              </Button>
              <Button
                variant="primary"
                size="28"
                loading={retrying}
                onClick={() => void handleRetry()}
              >
                {t('job.retryButton', undefined, locale)}
              </Button>
            </div>
          </div>
        )}

        {/* Cancelled notice */}
        {isCancelled && (
          <div
            data-testid="download-cancelled-banner"
            className="rounded-kw-md bg-kw-raised border border-kw-border px-3.5 py-3 text-[13px] text-kw-text flex flex-wrap items-center justify-between gap-3"
          >
            <span>{t('job.cancelledNotice', undefined, locale)}</span>
            <div className="flex items-center gap-2">
              <Button variant="secondary" size="28" onClick={onPickAnotherRange}>
                {t('job.pickAnotherRange', undefined, locale)}
              </Button>
              <Button
                variant="primary"
                size="28"
                loading={retrying}
                onClick={() => void handleRetry()}
              >
                {t('job.retryButton', undefined, locale)}
              </Button>
            </div>
          </div>
        )}

        {/* Success card */}
        {isSucceeded && (
          <div data-testid="download-success-card" className="space-y-4">
            <div className="space-y-1">
              <h2 className="text-[16px] leading-6 font-semibold text-kw-accent">
                {t('job.successTitle', undefined, locale)}
              </h2>
              <p className="text-[12px] leading-4 font-mono kw-tnum text-kw-text-muted">
                {t(
                  'job.successMeta',
                  {
                    width: detail.width ?? '—',
                    height: detail.height ?? '—',
                    fps: detail.fps ?? '30',
                    codec: detail.videoCodec ?? 'h264',
                    size: sizeBytesRaw > 0 ? formatBytesHuman(sizeBytesRaw) : '—',
                  },
                  locale
                )}
              </p>
              {needsProxy && (
                <p className="text-[12px] leading-4 text-kw-text-muted pt-1">
                  {t('job.proxyGeneratedNote', undefined, locale)}
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <Button variant="primary" size="32" onClick={onOpenEditor}>
                {t('job.openEditor', undefined, locale)}
              </Button>
              <Button variant="secondary" size="32" onClick={onPickAnotherRange}>
                {t('job.pickAnotherRange', undefined, locale)}
              </Button>
            </div>
          </div>
        )}
      </Panel>

      {/* Cancel button + calm hint line */}
      {isActive && job && (
        <div className="flex flex-wrap items-center gap-3">
          <Button
            variant="secondary"
            size="32"
            data-testid="download-cancel-button"
            onClick={() => setConfirmCancelOpen(true)}
          >
            {t('job.cancelButton', undefined, locale)}
          </Button>
          <span className="text-[13px] leading-5 text-kw-text-muted">
            {t('job.downloadCancelHint', undefined, locale)}
          </span>
        </div>
      )}

      {/* Collapsible Detail proses (never raw stderr) */}
      <div className="space-y-2">
        <button
          type="button"
          data-testid="download-details-toggle"
          aria-expanded={detailsOpen}
          onClick={() => setDetailsOpen((prev) => !prev)}
          className="inline-flex items-center gap-1.5 text-[12px] leading-4 text-kw-text-muted hover:text-kw-text transition-colors duration-kw-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-kw-accent rounded-kw-sm px-1 py-0.5"
        >
          <span>{t('job.detailsToggle', undefined, locale)}</span>
          {detailsOpen ? (
            <ChevronDown size={13} strokeWidth={1.5} aria-hidden="true" />
          ) : (
            <ChevronRight size={13} strokeWidth={1.5} aria-hidden="true" />
          )}
        </button>

        {detailsOpen && (
          <Panel
            data-testid="download-details-panel"
            padding="md"
            className="space-y-1.5 text-[12px] text-kw-text-muted font-mono kw-tnum"
          >
            <div className="flex justify-between gap-4">
              <span>{t('job.detailsRequestedRange', undefined, locale)}</span>
              <span className="text-kw-text">
                {`${formatTimecodeInput(rangeStartSec)} – ${formatTimecodeInput(rangeEndSec)}`}
              </span>
            </div>
            <div className="flex justify-between gap-4">
              <span>
                {t(
                  'job.detailsHandlesLine',
                  { before: handleBeforeSec, after: handleAfterSec },
                  locale
                )}
              </span>
              <span className="text-kw-text">—</span>
            </div>
            <div className="flex justify-between gap-4">
              <span>{t('job.detailsEstimatedSize', undefined, locale)}</span>
              <span className="text-kw-text">
                {estimatedSizeBytes > 0
                  ? formatBytesHuman(estimatedSizeBytes)
                  : sizeBytesRaw > 0
                    ? formatBytesHuman(sizeBytesRaw)
                    : '—'}
              </span>
            </div>
            <div className="flex justify-between gap-4">
              <span>{t('job.detailsCurrentPhase', undefined, locale)}</span>
              <span className="text-kw-text">{stageLabel}</span>
            </div>
            <div className="flex justify-between gap-4">
              <span>{t('job.detailsCacheKey', undefined, locale)}</span>
              <span className="text-kw-text">
                {hasCacheKey
                  ? t('job.detailsCachePresent', undefined, locale)
                  : t('job.detailsCacheMissing', undefined, locale)}
              </span>
            </div>
          </Panel>
        )}
      </div>

      {/* Cancel confirmation dialog */}
      <Dialog
        open={confirmCancelOpen}
        onClose={() => setConfirmCancelOpen(false)}
        locale={locale}
        data-testid="cancel-confirm-dialog"
        title={t('job.cancelConfirmTitle', undefined, locale)}
        description={t('job.cancelConfirmBody', undefined, locale)}
        footer={
          <>
            <Button variant="secondary" size="32" onClick={() => setConfirmCancelOpen(false)}>
              {t('job.cancelConfirmContinue', undefined, locale)}
            </Button>
            <Button
              variant="danger"
              size="32"
              loading={submittingCancel}
              data-testid="cancel-confirm-stop-btn"
              onClick={() => void handleConfirmCancel()}
            >
              {t('job.cancelConfirmStop', undefined, locale)}
            </Button>
          </>
        }
      >
        <p className="text-[12px] text-kw-text-muted">{summaryLine}</p>
      </Dialog>
    </section>
  );
}
