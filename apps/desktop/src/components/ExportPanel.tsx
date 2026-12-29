import { SupportedLocale, t } from '@klypwise/i18n';
import { Check, Film, FolderOpen, Info, Play } from 'lucide-react';
import { useState } from 'react';
import { AppCommandError, JobEventPayload, JobRecord } from '../ipc/bindings';
import { Banner, Button, Chip, Dialog, ErrorBannerAction, Panel, toErrorBannerModel } from '../ui';
import { formatEtaDisplay, formatRateDisplay, formatShortDurationUnit } from '../utils/etaFormat';
import { formatBytesHuman, formatDurationHms } from '../utils/format';

/** Export job states parsed from the live event or persisted job record. */
export type ExportPanelMode =
  | 'confirm'
  | 'running'
  | 'succeeded'
  | 'failed'
  | 'cancelled'
  | 'interrupted';

export interface ExportPanelProps {
  locale: SupportedLocale;
  mode: ExportPanelMode | null;
  job: JobRecord | null;
  liveEvent: JobEventPayload | null;
  outputDir: string;
  estimatedSizeBytes?: number;
  estimatedTimeSeconds?: number;
  encoderLabel?: string;
  clipDurationMs?: number;
  onStartExport: () => Promise<void>;
  onCancelExport: (jobId: string) => Promise<void>;
  onRetryExport: (jobId: string) => Promise<void>;
  onOpenFolder: (folderPath: string) => Promise<void>;
  onPlayFile: (filePath: string) => Promise<void>;
  onExportAgain: () => void;
  onViewInClips?: () => void;
  onDismiss: () => void;
  onOpenDiagnostics: () => void;
  busyError?: AppCommandError | null;
  exportHistory: JobRecord[];
}

const EXPORT_STAGES = ['render', 'verify', 'finalize'] as const;

const STAGE_I18N_KEY: Record<string, string> = {
  render: 'editor.export.stageRender',
  verify: 'editor.export.stageVerify',
  finalize: 'editor.export.stageFinalize',
};

const HISTORY_STATUS_KEY: Record<string, string> = {
  succeeded: 'editor.export.statusSucceeded',
  failed: 'editor.export.statusFailed',
  cancelled: 'editor.export.statusCancelled',
  interrupted: 'editor.export.statusInterrupted',
  running: 'editor.export.statusRunning',
  queued: 'editor.export.statusRunning',
};

export function parseExportEventPayload(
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

export function estimateExportOutputSizeBytes(
  durationMs: number,
  preset: 'standard' | 'small_file' = 'standard',
  audioKbps = 160
): number {
  const durationS = Math.max(0, durationMs) / 1000;
  const videoKbps = preset === 'small_file' ? 2500 : 4500;
  return Math.round(((videoKbps + audioKbps) * 1000 * durationS) / 8);
}

export function ExportPanel({
  locale,
  mode,
  job,
  liveEvent,
  outputDir,
  estimatedSizeBytes,
  estimatedTimeSeconds,
  encoderLabel,
  clipDurationMs,
  onStartExport,
  onCancelExport,
  onRetryExport,
  onOpenFolder,
  onPlayFile,
  onExportAgain,
  onViewInClips,
  onDismiss,
  onOpenDiagnostics,
  busyError,
  exportHistory,
}: ExportPanelProps) {
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const [submittingCancel, setSubmittingCancel] = useState(false);
  const [submittingStart, setSubmittingStart] = useState(false);
  const [retrying, setRetrying] = useState(false);

  if (mode === null && exportHistory.length === 0) {
    return null;
  }

  const event = parseExportEventPayload(job, liveEvent);
  const detail = event?.detail ?? {};

  const renderHistorySection = () => {
    if (exportHistory.length === 0) return null;
    return (
      <details data-testid="export-history-details" className="text-kw-text-muted pt-1">
        <summary className="cursor-pointer hover:text-kw-text text-[12px] font-medium">
          {t('editor.export.historyTitle', undefined, locale)} ({exportHistory.length})
        </summary>
        <ul className="mt-2 space-y-1.5 text-[11px] font-mono kw-tnum text-kw-text">
          {exportHistory.map((histJob) => {
            let histDetail: Record<string, string> = {};
            if (histJob.progress_json) {
              try {
                const parsed = JSON.parse(histJob.progress_json) as JobEventPayload;
                histDetail = parsed.detail ?? {};
              } catch {
                // Ignore invalid JSON in legacy rows
              }
            }
            const histSize = Number(histDetail.fileSizeBytes ?? '0');
            const histWidth = histDetail.outputWidth ?? histDetail.width ?? '';
            const histHeight = histDetail.outputHeight ?? histDetail.height ?? '';
            const histDimensions = histWidth && histHeight ? `${histWidth}×${histHeight}` : '—';
            const histEncoder = histDetail.encoder ?? '—';
            const histPath = histDetail.outputPath ?? '';
            const histDate = histJob.finished_at
              ? new Date(histJob.finished_at * 1000).toLocaleString(
                  locale === 'id' ? 'id-ID' : 'en-US'
                )
              : new Date(histJob.created_at * 1000).toLocaleString(
                  locale === 'id' ? 'id-ID' : 'en-US'
                );
            const statusKey = HISTORY_STATUS_KEY[histJob.status] ?? 'editor.export.statusFailed';
            const dirPath = histPath ? histPath.replace(/[\\/][^\\/]+$/, '') : '';
            const statusTone =
              histJob.status === 'succeeded'
                ? 'accent'
                : histJob.status === 'failed'
                  ? 'danger'
                  : 'neutral';
            return (
              <li
                key={histJob.id}
                data-testid={`export-history-item-${histJob.id.slice(0, 8)}`}
                className="flex flex-wrap items-center justify-between gap-2 bg-kw-surface border border-kw-border-subtle rounded-kw-md px-3 py-2"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span>
                      {t(
                        'editor.export.historyItem',
                        {
                          date: histDate,
                          dimensions: histDimensions,
                          size: histSize > 0 ? formatBytesHuman(histSize) : '—',
                          encoder: histEncoder,
                        },
                        locale
                      )}
                    </span>
                    <Chip tone={statusTone}>{t(statusKey, undefined, locale)}</Chip>
                  </div>
                  {histPath && (
                    <div className="text-[10px] text-kw-text-muted truncate max-w-md">
                      {histPath}
                    </div>
                  )}
                </div>
                {histJob.status === 'succeeded' && histPath && (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <Button
                      variant="secondary"
                      size="28"
                      onClick={() => void onOpenFolder(dirPath)}
                    >
                      {t('editor.export.openFolderButton', undefined, locale)}
                    </Button>
                    <Button
                      variant="secondary"
                      size="28"
                      onClick={() => void onPlayFile(histPath)}
                    >
                      {t('editor.export.playButton', undefined, locale)}
                    </Button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </details>
    );
  };

  if (mode === null) {
    return (
      <Panel data-testid="export-history-panel" padding="sm" className="text-[12px]">
        {renderHistorySection()}
      </Panel>
    );
  }

  /* ------------------------------------------------------------------ */
  /*  Confirmation dialog (matching Periksa dan ekspor.png layout)       */
  /* ------------------------------------------------------------------ */
  if (mode === 'confirm') {
    const estSizeLabel =
      typeof estimatedSizeBytes === 'number' && estimatedSizeBytes > 0
        ? formatBytesHuman(estimatedSizeBytes)
        : '—';
    const estTimeLabel =
      typeof estimatedTimeSeconds === 'number' && estimatedTimeSeconds > 0
        ? formatShortDurationUnit(Math.max(1, Math.round(estimatedTimeSeconds)), locale)
        : '—';
    const resolvedEncoderLabel =
      encoderLabel && encoderLabel.trim().length > 0
        ? encoderLabel
        : t('editor.export.confirmEncoderAuto', { chain: 'NVENC → QSV → AMF → MF' }, locale);
    const durLabel =
      typeof clipDurationMs === 'number' && clipDurationMs > 0
        ? formatDurationHms(clipDurationMs / 1000)
        : '—';

    return (
      <Dialog
        open={true}
        onClose={onDismiss}
        locale={locale}
        maxWidthClass="max-w-xl"
        data-testid="export-confirm-panel"
        title={t('editor.export.confirmTitle', undefined, locale)}
        description={t('editor.export.confirmFreeNote', undefined, locale)}
        footer={
          <>
            <Button
              variant="secondary"
              size="32"
              data-testid="btn-cancel-export-confirm"
              onClick={onDismiss}
            >
              {t('editor.export.confirmCancelButton', undefined, locale)}
            </Button>
            <Button
              variant="primary"
              size="32"
              loading={submittingStart}
              data-testid="btn-start-export"
              onClick={async () => {
                setSubmittingStart(true);
                try {
                  await onStartExport();
                } finally {
                  setSubmittingStart(false);
                }
              }}
            >
              {t('editor.export.confirmStartButton', undefined, locale)}
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-[12px]">
          <Panel padding="none" className="divide-y divide-kw-border-subtle">
            <div className="flex items-center justify-between px-3 py-2 text-kw-text">
              <span className="inline-flex items-center gap-2">
                <Check size={14} strokeWidth={1.75} className="text-kw-accent" aria-hidden="true" />
                <span>{t('editor.exportChecklist.durationRow', { duration: durLabel }, locale)}</span>
              </span>
              <span className="font-mono kw-tnum text-kw-text-muted">{'1080×1920'}</span>
            </div>
            <div
              data-testid="export-confirm-estimated-size"
              className="flex items-center justify-between px-3 py-2 text-kw-text"
            >
              <span>{t('editor.export.confirmEstimatedSize', { size: estSizeLabel }, locale)}</span>
              <span data-testid="export-confirm-estimated-time" className="font-mono kw-tnum text-kw-text-muted">
                {t('editor.export.confirmEstimatedTime', { time: estTimeLabel }, locale)}
              </span>
            </div>
            <div
              data-testid="export-confirm-encoder"
              className="flex items-center justify-between px-3 py-2 text-kw-text-muted"
            >
              <span>{t('editor.export.confirmEncoder', { encoder: resolvedEncoderLabel }, locale)}</span>
            </div>
            <div
              data-testid="export-confirm-output-dir"
              className="px-3 py-2 text-kw-text-muted"
            >
              {t('editor.export.confirmOutputDir', undefined, locale)}{' '}
              <span className="font-mono kw-tnum text-kw-text break-all">{outputDir}</span>
            </div>
            <div
              data-testid="export-checklist-placeholder"
              className="flex items-center gap-2 px-3 py-2 text-kw-text-muted"
            >
              <Info size={14} strokeWidth={1.5} className="text-kw-info shrink-0" aria-hidden="true" />
              <span>{t('editor.exportChecklist.noTemplate', undefined, locale)}</span>
            </div>
          </Panel>

          <div
            data-testid="export-free-note"
            className="text-[11px] text-kw-accent"
          >
            {t('editor.export.confirmFreeNote', undefined, locale)}
          </div>

          {busyError && (
            <Banner
              testId="export-busy-banner"
              locale={locale}
              error={toErrorBannerModel(busyError, locale)}
              onOpenDiagnostics={onOpenDiagnostics}
            />
          )}

          {renderHistorySection()}
        </div>
      </Dialog>
    );
  }

  /* ------------------------------------------------------------------ */
  /*  Active / terminal states                                           */
  /* ------------------------------------------------------------------ */
  const isRunning = mode === 'running';
  const isSucceeded = mode === 'succeeded';
  const isFailed = mode === 'failed';
  const isCancelled = mode === 'cancelled';
  const isInterrupted = mode === 'interrupted';

  const currentStageId = event?.stage.id ?? job?.stage ?? 'render';
  const currentStageIdx = Math.max(
    0,
    EXPORT_STAGES.findIndex((s) => s === currentStageId)
  );
  const overallPct = Math.min(100, Math.max(0, event?.overall.percent ?? (isSucceeded ? 100 : 0)));
  const etaText = formatEtaDisplay(event?.eta, locale, false);
  const rateText = formatRateDisplay(event?.rate, locale);
  const stallStatus = detail.stallStatus ?? 'normal';

  const handleConfirmCancel = async () => {
    if (!job) return;
    setSubmittingCancel(true);
    try {
      await onCancelExport(job.id);
      setConfirmingCancel(false);
    } finally {
      setSubmittingCancel(false);
    }
  };

  const handleRetry = async () => {
    if (!job) return;
    setRetrying(true);
    try {
      await onRetryExport(job.id);
    } finally {
      setRetrying(false);
    }
  };

  const outputPath = detail.outputPath ?? '';
  const fileSizeBytes = Number(detail.fileSizeBytes ?? '0');
  const durationMs = Number(detail.durationMs ?? '0');
  const outputWidth = detail.outputWidth ?? detail.width ?? '1080';
  const outputHeight = detail.outputHeight ?? detail.height ?? '1920';
  const outputFps = detail.outputFps ?? '60';
  const encoder = detail.encoder ?? '';
  const preset = detail.preset ?? '';
  const renderSpeed = detail.renderXRealtime ?? '';
  const fallbackNotice = detail.fallbackNotice ?? '';

  const failureActions: ErrorBannerAction[] = [];
  if (isFailed && job) {
    const actionKeys = event?.error?.actionKeys ?? ['retry'];
    for (const key of actionKeys) {
      if (key === 'retry') {
        failureActions.push({
          label: t('editor.export.retryButton', undefined, locale),
          variant: failureActions.length === 0 ? 'primary' : 'secondary',
          onClick: () => void handleRetry(),
        });
      } else if (key === 'diagnostics') {
        failureActions.push({
          label: t('errorBanner.openDiagnostics', undefined, locale),
          onClick: onOpenDiagnostics,
        });
      }
    }
    if (failureActions.length === 0) {
      failureActions.push({
        label: t('editor.export.retryButton', undefined, locale),
        variant: 'primary',
        onClick: () => void handleRetry(),
      });
    }
  }

  return (
    <Panel data-testid="export-panel" padding="md" className="space-y-3 text-[12px]">
      {(isRunning || isSucceeded) && (
        <ol className="flex flex-wrap items-center gap-2 text-[12px]">
          {EXPORT_STAGES.map((sid, idx) => {
            const isDone = isSucceeded || idx < currentStageIdx;
            const isCurr = !isDone && idx === currentStageIdx;
            const tone = isDone
              ? 'bg-kw-accent-weak text-kw-accent border-kw-accent/30'
              : isCurr
                ? 'bg-kw-accent text-kw-on-accent border-kw-accent font-medium'
                : 'bg-kw-raised text-kw-text-muted border-kw-border-subtle';
            return (
              <li
                key={sid}
                data-testid={`export-stage-${sid}`}
                className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded-kw-sm border ${tone}`}
              >
                {isDone && <Check size={12} strokeWidth={2} aria-hidden="true" />}
                {isCurr && (
                  <span className="text-[8px] leading-none" aria-hidden="true">
                    ●
                  </span>
                )}
                <span>
                  {t(STAGE_I18N_KEY[sid] ?? 'editor.export.stageRender', undefined, locale)}
                </span>
              </li>
            );
          })}
        </ol>
      )}

      {isRunning && (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <span data-testid="export-status-line" className="text-kw-text font-medium">
              {t(
                'editor.export.progressStep',
                { current: currentStageIdx + 1, total: EXPORT_STAGES.length },
                locale
              )}{' '}
              · <strong className="font-mono kw-tnum text-[18px]">{Math.round(overallPct)}%</strong> ·{' '}
              <span className="text-kw-text-muted">{etaText}</span>
            </span>
            {rateText && (
              <span data-testid="export-rate-text" className="text-kw-text-muted font-mono kw-tnum">
                {rateText}
              </span>
            )}
          </div>

          <div className="w-full h-1.5 bg-kw-raised rounded-kw-full overflow-hidden">
            <div
              data-testid="export-progress-bar"
              className="h-full bg-kw-accent transition-[width] duration-kw-panel ease-kw motion-reduce:transition-none"
              style={{ width: `${overallPct}%` }}
            />
          </div>

          {detail.encoder && (
            <div className="flex flex-wrap gap-3 text-kw-text-muted font-mono kw-tnum text-[11px]">
              <span>{t('editor.export.progressEncoder', { encoder: detail.encoder }, locale)}</span>
              {detail.fps && (
                <span>{t('editor.export.progressFps', { fps: detail.fps }, locale)}</span>
              )}
            </div>
          )}
        </div>
      )}

      {isRunning && stallStatus === 'slow_warning' && (
        <div
          data-testid="export-stall-warning"
          role="status"
          className="bg-kw-warning-weak border border-kw-warning/40 text-kw-warning rounded-kw-md px-3 py-2"
        >
          {t('job.stallWarning', undefined, locale)}
        </div>
      )}

      {isRunning && stallStatus === 'stalled_retry' && (
        <div
          data-testid="export-stall-retry"
          role="alert"
          className="bg-kw-warning-weak border border-kw-warning/40 text-kw-text rounded-kw-md px-3 py-2 flex flex-wrap items-center justify-between gap-2"
        >
          <span>{t('job.stallRetryHint', undefined, locale)}</span>
          <Button
            variant="secondary"
            size="28"
            onClick={() => void handleConfirmCancel()}
          >
            {t('editor.export.cancelButton', undefined, locale)}
          </Button>
        </div>
      )}

      {fallbackNotice && isRunning && (
        <div
          data-testid="export-fallback-notice"
          className="bg-kw-warning-weak border border-kw-warning/40 text-kw-warning rounded-kw-md px-3 py-2"
        >
          {fallbackNotice}
        </div>
      )}

      {isRunning && (
        <div
          data-testid="export-editing-blocked"
          className="bg-kw-raised border border-kw-border-subtle text-kw-text-muted rounded-kw-md px-3 py-2"
        >
          {t('editor.export.editingBlockedNotice', undefined, locale)}
        </div>
      )}

      {isRunning && !confirmingCancel && (
        <div className="flex justify-end pt-1">
          <Button
            variant="secondary"
            size="28"
            data-testid="export-cancel-button"
            onClick={() => setConfirmingCancel(true)}
          >
            {t('editor.export.cancelButton', undefined, locale)}
          </Button>
        </div>
      )}

      <Dialog
        open={isRunning && confirmingCancel}
        onClose={() => setConfirmingCancel(false)}
        locale={locale}
        data-testid="export-cancel-confirm-dialog"
        title={t('editor.export.cancelConfirmTitle', undefined, locale)}
        description={t('editor.export.cancelConfirmBody', undefined, locale)}
        footer={
          <>
            <Button
              variant="secondary"
              size="32"
              data-testid="btn-confirm-continue-export"
              disabled={submittingCancel}
              onClick={() => setConfirmingCancel(false)}
            >
              {t('editor.export.cancelConfirmContinue', undefined, locale)}
            </Button>
            <Button
              variant="danger"
              size="32"
              data-testid="btn-confirm-stop-export"
              loading={submittingCancel}
              onClick={() => void handleConfirmCancel()}
            >
              {t('editor.export.cancelConfirmStop', undefined, locale)}
            </Button>
          </>
        }
      >
        <span className="text-[12px] text-kw-text-muted">{outputDir}</span>
      </Dialog>

      {isSucceeded && (
        <div data-testid="export-success-card" className="space-y-3">
          <strong className="text-[14px] font-semibold text-kw-accent block">
            {t('editor.export.successTitle', undefined, locale)}
          </strong>

          <div className="space-y-1 text-[12px] font-mono kw-tnum text-kw-text-muted">
            {outputPath && (
              <div data-testid="export-success-path" className="break-all text-kw-text">
                {t('editor.export.successOutputPath', { path: outputPath }, locale)}
              </div>
            )}
            {durationMs > 0 && (
              <div>
                {t(
                  'editor.export.successDuration',
                  { duration: formatDurationHms(durationMs / 1000) },
                  locale
                )}
              </div>
            )}
            {encoder && <div>{t('editor.export.successEncoder', { encoder, preset }, locale)}</div>}
            {fileSizeBytes > 0 && (
              <div>
                {t(
                  'editor.export.successMeta',
                  {
                    width: outputWidth,
                    height: outputHeight,
                    fps: outputFps,
                    codec: encoder || 'h264',
                    size: formatBytesHuman(fileSizeBytes),
                  },
                  locale
                )}
              </div>
            )}
            {renderSpeed && (
              <div>{t('editor.export.successSpeed', { speed: renderSpeed }, locale)}</div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            {outputPath && (
              <>
                <Button
                  variant="primary"
                  size="32"
                  leftIcon={<FolderOpen size={14} strokeWidth={1.5} />}
                  data-testid="btn-open-export-folder"
                  onClick={() => {
                    const dirPath = outputPath.replace(/[\\/][^\\/]+$/, '');
                    void onOpenFolder(dirPath);
                  }}
                >
                  {t('editor.export.openFolderButton', undefined, locale)}
                </Button>
                <Button
                  variant="secondary"
                  size="32"
                  leftIcon={<Play size={14} strokeWidth={1.5} />}
                  data-testid="btn-play-export"
                  onClick={() => void onPlayFile(outputPath)}
                >
                  {t('editor.export.playButton', undefined, locale)}
                </Button>
              </>
            )}
            {onViewInClips && (
              <Button
                variant="secondary"
                size="32"
                leftIcon={<Film size={14} strokeWidth={1.5} />}
                data-testid="btn-view-in-clips"
                onClick={onViewInClips}
              >
                {t('editor.exportChecklist.viewInClips', undefined, locale)}
              </Button>
            )}
            <Button
              variant="ghost"
              size="32"
              data-testid="btn-export-again"
              onClick={onExportAgain}
            >
              {t('editor.export.exportAgainButton', undefined, locale)}
            </Button>
          </div>
        </div>
      )}

      {isInterrupted && (
        <div
          data-testid="export-interrupted-banner"
          role="alert"
          className="bg-kw-warning-weak border border-kw-warning/40 text-kw-text rounded-kw-md px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2"
        >
          <span>{t('editor.export.interruptedNotice', undefined, locale)}</span>
          <Button
            variant="primary"
            size="28"
            data-testid="btn-retry-interrupted-export"
            loading={retrying}
            onClick={() => void handleRetry()}
          >
            {t('editor.export.retryButton', undefined, locale)}
          </Button>
        </div>
      )}

      {isCancelled && (
        <div
          data-testid="export-cancelled-banner"
          className="bg-kw-raised border border-kw-border text-kw-text rounded-kw-md px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2"
        >
          <span>{t('editor.export.cancelledNotice', undefined, locale)}</span>
          <div className="flex items-center gap-2">
            {job && (
              <Button
                variant="primary"
                size="28"
                data-testid="btn-retry-cancelled-export"
                loading={retrying}
                onClick={() => void handleRetry()}
              >
                {t('editor.export.retryButton', undefined, locale)}
              </Button>
            )}
            <Button
              variant="secondary"
              size="28"
              data-testid="btn-export-again-cancelled"
              onClick={onExportAgain}
            >
              {t('editor.export.exportAgainButton', undefined, locale)}
            </Button>
          </div>
        </div>
      )}

      {isFailed && (
        <Banner
          testId="export-error-banner"
          locale={locale}
          error={toErrorBannerModel(
            {
              code: event?.error?.code ?? job?.error_code ?? 'E_UNKNOWN',
              message_key:
                event?.error?.messageKey ??
                `err.${event?.error?.code ?? job?.error_code ?? 'E_UNKNOWN'}.body`,
              message: job?.error_detail ?? t('err.E_UNKNOWN.body', undefined, locale),
              detail: detail.errorDetail ?? job?.error_detail ?? '',
              disk_bounds: null,
            },
            locale,
            failureActions
          )}
          onOpenDiagnostics={onOpenDiagnostics}
        />
      )}

      {renderHistorySection()}
    </Panel>
  );
}
