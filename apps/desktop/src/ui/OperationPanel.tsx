import { SupportedLocale, t } from '@klypwise/i18n';
import { Check, Circle, CircleDot } from 'lucide-react';
import { useState } from 'react';
import { AppCommandError, JobEventPayload, JobRecord } from '../ipc/bindings';
import { formatEtaDisplay, formatRateDisplay } from '../utils/etaFormat';
import { formatBytesHuman } from '../utils/format';
import { Banner, ErrorBannerAction, toErrorBannerModel } from './Banner';
import { Button } from './Button';
import { Panel } from './Panel';

interface OperationPanelProps {
  locale: SupportedLocale;
  job: JobRecord | null;
  liveEvent: JobEventPayload | null;
  busyError?: AppCommandError | null;
  onCancelJob: (jobId: string) => Promise<void>;
  onRetryJob: (jobId: string) => Promise<void>;
  onNavigateRepair?: () => void;
  onNavigateDiagnostics?: () => void;
  onOpenEditor?: () => void;
}

const STAGE_LABEL_BY_ID: Record<string, string> = {
  probe: 'job.stage.probe',
  download: 'job.stage.download',
  prepare_preview: 'job.stage.preparePreview',
  build: 'job.stage.build',
  extract_audio: 'job.stage.extractAudio',
  transcribe: 'job.stage.transcribe',
  map: 'job.stage.map',
};

export function parseJobProgressPayload(
  job: JobRecord | null,
  liveEvent: JobEventPayload | null
): JobEventPayload | null {
  if (liveEvent && (!job || liveEvent.jobId === job.id)) {
    return liveEvent;
  }
  if (job?.progress_json) {
    try {
      return JSON.parse(job.progress_json) as JobEventPayload;
    } catch {
      return null;
    }
  }
  return null;
}

export function OperationPanel({
  locale,
  job,
  liveEvent,
  busyError,
  onCancelJob,
  onRetryJob,
  onNavigateRepair,
  onNavigateDiagnostics,
  onOpenEditor,
}: OperationPanelProps) {
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const [submittingCancel, setSubmittingCancel] = useState(false);
  const [retrying, setRetrying] = useState(false);

  if (!job && !busyError) {
    return null;
  }

  const event = parseJobProgressPayload(job, liveEvent);
  const effectiveState = liveEvent?.state ?? job?.status ?? 'queued';
  const isActive = effectiveState === 'queued' || effectiveState === 'running';
  const isInterrupted = effectiveState === 'interrupted';
  const isFailed = effectiveState === 'failed';
  const isCancelled = effectiveState === 'cancelled';
  const isSucceeded = effectiveState === 'succeeded';

  const effectiveKind = event?.kind ?? job?.kind ?? 'generate';
  const currentStageId =
    event?.stage.id ?? job?.stage ?? (effectiveKind === 'captions' ? 'extract_audio' : 'probe');
  const detail = event?.detail ?? {};
  const needsProxy =
    effectiveKind !== 'captions' &&
    (detail.needsProxy === 'true' ||
      event?.stage.count === 4 ||
      currentStageId === 'prepare_preview');

  const stages =
    effectiveKind === 'captions'
      ? ['extract_audio', 'transcribe', 'map']
      : needsProxy
        ? ['probe', 'download', 'prepare_preview', 'build']
        : ['probe', 'download', 'build'];

  const currentStageIdx = Math.max(
    0,
    stages.findIndex((s) => s === currentStageId)
  );
  const overallPct = Math.min(100, Math.max(0, event?.overall.percent ?? (isSucceeded ? 100 : 0)));
  const isStartupIndeterminate =
    isActive && currentStageId === 'download' && detail.startup === 'true';
  const stallStatus = detail.stallStatus ?? 'normal';
  const isCacheHit = detail.cacheHit === 'true';

  const stageTitleKey = STAGE_LABEL_BY_ID[currentStageId] ?? 'job.stage.download';
  const stageLabel = isStartupIndeterminate
    ? t('job.preparingDownload', undefined, locale)
    : t(stageTitleKey, undefined, locale);

  const etaText = formatEtaDisplay(event?.eta, locale, isStartupIndeterminate);
  const rateText = formatRateDisplay(event?.rate, locale);

  const handleConfirmCancel = async () => {
    if (!job) return;
    setSubmittingCancel(true);
    try {
      await onCancelJob(job.id);
      setConfirmingCancel(false);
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

  const sizeBytesRaw = Number(detail.sizeBytes ?? '0');
  const widthRaw = detail.width;
  const heightRaw = detail.height;
  const fpsRaw = detail.fps;
  const codecRaw = detail.videoCodec;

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
    <Panel
      data-testid="operation-panel"
      tone="surface"
      padding="md"
      className="space-y-3 text-[12px]"
    >
      {busyError && (
        <Banner
          testId="operation-busy-banner"
          locale={locale}
          error={toErrorBannerModel(busyError, locale)}
          onOpenDiagnostics={onNavigateDiagnostics ?? (() => undefined)}
        />
      )}

      {job && (
        <>
          {/* Stage list */}
          <ol className="flex flex-wrap items-center gap-2 text-[12px]">
            {stages.map((sid, idx) => {
              const isDone = isSucceeded || idx < currentStageIdx;
              const isCurr = !isDone && idx === currentStageIdx;
              const tone = isDone
                ? 'text-kw-accent border-kw-accent/35 bg-kw-accent-weak'
                : isCurr
                  ? 'text-kw-text border-kw-accent bg-kw-raised font-medium'
                  : 'text-kw-text-muted border-kw-border bg-kw-bg';
              return (
                <li
                  key={sid}
                  data-testid={`job-stage-${sid}`}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-kw-full border ${tone}`}
                >
                  <span aria-hidden="true" className="inline-flex items-center">
                    {isDone ? (
                      <Check size={12} strokeWidth={2} />
                    ) : isCurr ? (
                      <CircleDot size={12} strokeWidth={1.75} />
                    ) : (
                      <Circle size={12} strokeWidth={1.5} />
                    )}
                  </span>
                  <span>
                    {t(STAGE_LABEL_BY_ID[sid] ?? 'job.stage.download', undefined, locale)}
                  </span>
                </li>
              );
            })}
          </ol>

          {/* Status summary line + overall bar */}
          {!isFailed && !isInterrupted && !isCancelled && !isSucceeded && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span data-testid="operation-status-line" className="text-kw-text font-medium">
                  {t('job.stepOf', { current: currentStageIdx + 1, total: stages.length }, locale)}{' '}
                  · {stageLabel} ·{' '}
                  <strong className="font-mono kw-tnum">{Math.round(overallPct)}%</strong> ·{' '}
                  <span className="text-kw-accent">{etaText}</span>
                </span>
                {rateText && (
                  <span
                    data-testid="operation-rate-text"
                    className="text-kw-text-muted font-mono kw-tnum"
                  >
                    {rateText}
                  </span>
                )}
              </div>

              <div className="w-full h-2 bg-kw-bg rounded-kw-full overflow-hidden border border-kw-border">
                {isStartupIndeterminate ? (
                  <div
                    data-testid="operation-indeterminate-bar"
                    className="h-full w-1/3 bg-kw-accent rounded-kw-full animate-pulse"
                  />
                ) : (
                  <div
                    data-testid="operation-progress-bar"
                    className="h-full bg-kw-accent transition-all duration-kw-panel ease-kw"
                    style={{ width: `${overallPct}%` }}
                  />
                )}
              </div>
            </div>
          )}

          {/* Stall warnings (15 s / 60 s) */}
          {isActive && stallStatus === 'slow_warning' && (
            <div
              data-testid="operation-stall-warning"
              role="status"
              className="bg-kw-warning-weak border border-kw-warning/45 text-kw-warning rounded-kw-md px-3 py-2"
            >
              {t('job.stallWarning', undefined, locale)}
            </div>
          )}

          {isActive && stallStatus === 'stalled_retry' && (
            <div
              data-testid="operation-stall-retry"
              role="alert"
              className="bg-kw-warning-weak border border-kw-warning/45 text-kw-text rounded-kw-md px-3 py-2 flex flex-wrap items-center justify-between gap-2"
            >
              <span>{t('job.stallRetryHint', undefined, locale)}</span>
              <Button
                variant="secondary"
                size="28"
                disabled={retrying}
                onClick={() => void handleConfirmCancel()}
              >
                {t('job.cancelButton', undefined, locale)}
              </Button>
            </div>
          )}

          {/* Interrupted job banner */}
          {isInterrupted && (
            <div
              data-testid="operation-interrupted-banner"
              role="alert"
              className="bg-kw-warning-weak border border-kw-warning/45 text-kw-text rounded-kw-md px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2"
            >
              <span>{t('job.interruptedNotice', { stage: stageLabel }, locale)}</span>
              <Button
                variant="primary"
                size="28"
                disabled={retrying}
                onClick={() => void handleRetry()}
              >
                {t('job.retryButton', undefined, locale)}
              </Button>
            </div>
          )}

          {/* Cancelled banner */}
          {isCancelled && (
            <div
              data-testid="operation-cancelled-banner"
              className="bg-kw-raised border border-kw-border text-kw-text rounded-kw-md px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2"
            >
              <span>{t('job.cancelledNotice', undefined, locale)}</span>
              <Button
                variant="primary"
                size="28"
                disabled={retrying}
                onClick={() => void handleRetry()}
              >
                {t('job.retryButton', undefined, locale)}
              </Button>
            </div>
          )}

          {/* Failure banner */}
          {isFailed && (
            <Banner
              testId="operation-error-banner"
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
              onOpenDiagnostics={onNavigateDiagnostics ?? (() => undefined)}
            />
          )}

          {/* Cache hit notice */}
          {isCacheHit && (isSucceeded || isActive) && (
            <div
              data-testid="operation-cache-hit-notice"
              className="bg-kw-info-weak border border-kw-info/40 text-kw-info rounded-kw-md px-3 py-2"
            >
              {t('job.cacheHitNotice', undefined, locale)}
            </div>
          )}

          {/* Success summary card */}
          {isSucceeded && (
            <div
              data-testid="operation-success-card"
              className="bg-kw-accent-weak border border-kw-accent/35 rounded-kw-md p-3.5 space-y-2.5 text-kw-text"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <strong className="text-[13px] font-semibold text-kw-accent">
                  {effectiveKind === 'captions'
                    ? t('job.captionsSuccessTitle', { count: detail.wordCount ?? '0' }, locale)
                    : t('job.successTitle', undefined, locale)}
                </strong>
                {effectiveKind !== 'captions' && widthRaw && heightRaw && (
                  <span className="text-[12px] font-mono kw-tnum text-kw-text">
                    {t(
                      'job.successMeta',
                      {
                        width: widthRaw,
                        height: heightRaw,
                        fps: fpsRaw ?? '30',
                        codec: codecRaw ?? 'h264',
                        size: sizeBytesRaw > 0 ? formatBytesHuman(sizeBytesRaw) : '—',
                      },
                      locale
                    )}
                  </span>
                )}
              </div>

              {needsProxy && (
                <p data-testid="operation-proxy-note" className="text-[12px] text-kw-text-muted">
                  {t('job.proxyGeneratedNote', undefined, locale)}
                </p>
              )}

              {effectiveKind !== 'captions' && (
                <div className="flex items-center gap-2 pt-0.5">
                  <Button
                    variant="primary"
                    size="32"
                    data-testid="operation-open-editor-button"
                    disabled={!onOpenEditor}
                    onClick={onOpenEditor}
                  >
                    {t('job.openEditor', undefined, locale)}
                  </Button>
                  {!onOpenEditor && (
                    <span className="text-[12px] text-kw-text-muted">
                      {t('range.comingSoon', undefined, locale)}
                    </span>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Details disclosure & Cancel button */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <details className="text-kw-text-muted">
              <summary className="cursor-pointer hover:text-kw-text">
                {t('job.detailsToggle', undefined, locale)}
              </summary>
              <div className="mt-1.5 font-mono kw-tnum text-[11px] text-kw-text-muted space-y-0.5">
                <div>
                  {t(
                    'job.detailsMeta',
                    {
                      id: job.id.slice(0, 8),
                      attempt: job.attempt,
                      stage: currentStageId,
                    },
                    locale
                  )}
                </div>
                {detail.handleBeforeMs !== undefined && (
                  <div>
                    {t(
                      'job.detailsHandles',
                      {
                        before: detail.handleBeforeMs,
                        after: detail.handleAfterMs ?? '0',
                      },
                      locale
                    )}
                  </div>
                )}
                {Number.isFinite(sizeBytesRaw) && sizeBytesRaw > 0 && (
                  <div>
                    {t('job.detailsSize', { size: formatBytesHuman(sizeBytesRaw) }, locale)}
                  </div>
                )}
              </div>
            </details>

            {isActive && !confirmingCancel && (
              <Button
                variant="secondary"
                size="28"
                data-testid="operation-cancel-button"
                onClick={() => setConfirmingCancel(true)}
              >
                {t('job.cancelButton', undefined, locale)}
              </Button>
            )}
          </div>

          {/* Non-resumable download cancel confirmation */}
          {isActive && confirmingCancel && (
            <div
              data-testid="cancel-confirm-dialog"
              role="alertdialog"
              aria-labelledby="cancel-confirm-title"
              className="bg-kw-danger-weak border border-kw-danger/45 rounded-kw-md p-3 space-y-2 text-kw-text"
            >
              <div id="cancel-confirm-title" className="font-semibold text-kw-danger">
                {t('job.cancelConfirmTitle', undefined, locale)}
              </div>
              <p className="text-kw-text">{t('job.cancelConfirmBody', undefined, locale)}</p>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="danger"
                  size="28"
                  disabled={submittingCancel}
                  onClick={() => void handleConfirmCancel()}
                >
                  {t('job.cancelConfirmStop', undefined, locale)}
                </Button>
                <Button
                  variant="secondary"
                  size="28"
                  disabled={submittingCancel}
                  onClick={() => setConfirmingCancel(false)}
                >
                  {t('job.cancelConfirmContinue', undefined, locale)}
                </Button>
              </div>
            </div>
          )}
        </>
      )}
    </Panel>
  );
}
