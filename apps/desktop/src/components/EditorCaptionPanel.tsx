import { SupportedLocale, t } from '@klypwise/i18n';
import {
  CaptionStyle,
  CaptionStylePresetId,
  Composition,
  effectiveCaptionAnimation,
  groupCaptionWordsIntoCues,
} from '@klypwise/shared';
import { UIEvent, useMemo, useState } from 'react';
import type { EditorAction } from '../editor/editorState';
import {
  AppCommandError,
  CaptionsEtaPreview,
  JobEventPayload,
  JobRecord,
  PreviewCaptionsClipOutcome,
} from '../ipc/bindings';
import { Banner, Button, Dialog, OperationPanel, Switch, toErrorBannerModel } from '../ui';
import { formatDurationRangeSeconds } from '../utils/etaFormat';
import { formatTimecodeMs } from '../utils/timecode';

interface EditorCaptionPanelProps {
  locale: SupportedLocale;
  composition: Composition;
  playheadOutputMs: number;
  etaPreview: CaptionsEtaPreview | null;
  captionJob: JobRecord | null;
  captionLiveEvent: JobEventPayload | null;
  captionBusyError: AppCommandError | null;
  accuratePreviewLoading: boolean;
  accuratePreviewOutcome: PreviewCaptionsClipOutcome | null;
  accuratePreviewUrl: string | null;
  accuratePreviewError: AppCommandError | null;
  editingDisabled: boolean;
  onDispatch: (action: EditorAction) => void;
  onGenerateCaptions: () => Promise<void>;
  onCancelCaptions: (jobId: string) => Promise<void>;
  onSeekToOutputMs: (outputMs: number) => void;
  onRunAccuratePreview: () => Promise<void>;
  onCloseAccuratePreview: () => void;
  onOpenDiagnostics: () => void;
}

const FONT_OPTIONS: CaptionStyle['fontFamily'][] = ['Montserrat', 'Poppins', 'Inter', 'Anton'];
const ESTIMATED_CUE_HEIGHT_PX = 96;
const VIRTUAL_OVERSCAN_CUES = 4;

export function EditorCaptionPanel({
  locale,
  composition,
  playheadOutputMs,
  etaPreview,
  captionJob,
  captionLiveEvent,
  captionBusyError,
  accuratePreviewLoading,
  accuratePreviewOutcome,
  accuratePreviewUrl,
  accuratePreviewError,
  editingDisabled,
  onDispatch,
  onGenerateCaptions,
  onCancelCaptions,
  onSeekToOutputMs,
  onRunAccuratePreview,
  onCloseAccuratePreview,
  onOpenDiagnostics,
}: EditorCaptionPanelProps) {
  const [profanityDismissed, setProfanityDismissed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('klypwise.captions.profanityHintDismissed') === '1';
    } catch {
      return false;
    }
  });
  const [slowModelDismissed, setSlowModelDismissed] = useState(false);
  const [scrollTop, setScrollTop] = useState(0);

  const captions = composition.captions;
  const isJobRunning =
    captionJob !== null && (captionJob.status === 'queued' || captionJob.status === 'running');

  const cues = useMemo(
    () => groupCaptionWordsIntoCues(captions.words, captions.style),
    [captions.words, captions.style]
  );

  // Simple deterministic window virtualization when cue list grows large
  const useVirtualization = cues.length > 25;
  const visibleStart = useVirtualization
    ? Math.max(0, Math.floor(scrollTop / ESTIMATED_CUE_HEIGHT_PX) - VIRTUAL_OVERSCAN_CUES)
    : 0;
  const visibleEnd = useVirtualization ? Math.min(cues.length, visibleStart + 14) : cues.length;
  const visibleCues = cues.slice(visibleStart, visibleEnd);
  const topPadPx = useVirtualization ? visibleStart * ESTIMATED_CUE_HEIGHT_PX : 0;
  const bottomPadPx = useVirtualization
    ? Math.max(0, (cues.length - visibleEnd) * ESTIMATED_CUE_HEIGHT_PX)
    : 0;

  const effectiveAnim = useMemo(
    () => effectiveCaptionAnimation(captions.style.animation, captions.words),
    [captions.style.animation, captions.words]
  );
  const showDtwFallbackNotice =
    captions.style.animation === 'word_highlight' && effectiveAnim !== 'word_highlight';

  const handleDismissProfanity = () => {
    setProfanityDismissed(true);
    try {
      window.localStorage.setItem('klypwise.captions.profanityHintDismissed', '1');
    } catch {
      // Ignore storage errors cleanly
    }
  };

  const etaRangeText = etaPreview
    ? formatDurationRangeSeconds(etaPreview.lowSeconds, etaPreview.highSeconds, locale)
    : null;

  return (
    <div data-testid="editor-caption-panel" className="space-y-4 text-[12px]">
      {/* Header & Top Action Bar */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-[13px] font-semibold text-kw-text">
            {t('editor.captions.title', undefined, locale)}
          </h3>
          <Switch
            data-testid="toggle-captions-enabled"
            ariaLabel={t('editor.captions.enabledToggle', undefined, locale)}
            disabled={editingDisabled}
            checked={captions.enabled}
            onCheckedChange={(checked) =>
              onDispatch({ type: 'setCaptionsEnabled', enabled: checked })
            }
            label={t('editor.captions.enabledToggle', undefined, locale)}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 text-kw-text-muted flex-1 min-w-[130px]">
            <span className="sr-only">{t('editor.captions.languageLabel', undefined, locale)}</span>
            <select
              data-testid="select-captions-language"
              aria-label={t('editor.captions.languageLabel', undefined, locale)}
              disabled={editingDisabled || isJobRunning}
              value={captions.language}
              onChange={(ev) =>
                onDispatch({
                  type: 'setCaptionsLanguage',
                  language: ev.target.value as Composition['captions']['language'],
                })
              }
              className="w-full h-8 bg-kw-bg border border-kw-border rounded-kw-sm px-2 text-kw-text text-[12px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-kw-accent"
            >
              <option value="id">{t('editor.captions.langId', undefined, locale)}</option>
              <option value="en">{t('editor.captions.langEn', undefined, locale)}</option>
              <option value="auto">{t('editor.captions.langAuto', undefined, locale)}</option>
            </select>
          </label>

          <Button
            variant="primary"
            size="32"
            data-testid="btn-generate-captions"
            disabled={editingDisabled || isJobRunning}
            onClick={() => void onGenerateCaptions()}
          >
            {captions.words.length > 0 || captions.status === 'stale'
              ? t('editor.captions.regenerateButton', undefined, locale)
              : t('editor.captions.generateButton', undefined, locale)}
          </Button>
        </div>
      </div>

      {/* Pre-start ETA Estimate */}
      {etaPreview && etaRangeText && (
        <div
          data-testid="captions-eta-estimate"
          className="text-[11px] text-kw-text-muted bg-kw-bg border border-kw-border-subtle rounded-kw-md px-3 py-2 font-mono kw-tnum"
        >
          {t(
            'editor.captions.etaEstimate',
            { range: etaRangeText, model: etaPreview.modelId },
            locale
          )}
        </div>
      )}

      {/* Dismissible lighter-model suggestion info Banner */}
      {etaPreview?.downgradeSuggested &&
        etaPreview.suggestedLighterModel &&
        !slowModelDismissed && (
          <Banner
            tone="info"
            testId="captions-slow-model-hint"
            locale={locale}
            error={{
              code: '',
              title: t('settings.speechDowngradeTitle', undefined, locale),
              message: t(
                'editor.captions.slowModelHint',
                {
                  current: etaPreview.modelId,
                  lighter: etaPreview.suggestedLighterModel,
                },
                locale
              ),
              actions: [
                {
                  label: t('editor.captions.dismissHint', undefined, locale),
                  onClick: () => setSlowModelDismissed(true),
                },
              ],
            }}
          />
        )}

      {/* Stale Banner when trim expanded outside transcribed coverage */}
      {captions.status === 'stale' && (
        <div
          data-testid="captions-stale-banner"
          role="alert"
          className="bg-kw-warning-weak border border-kw-warning/40 text-kw-text rounded-kw-md px-3 py-2.5 space-y-2"
        >
          <p className="text-[12px] leading-4">
            {t('editor.captions.staleBanner', undefined, locale)}
          </p>
          <Button
            variant="primary"
            size="28"
            data-testid="btn-regenerate-stale-captions"
            disabled={editingDisabled || isJobRunning}
            onClick={() => void onGenerateCaptions()}
          >
            {t('editor.captions.regenerateButton', undefined, locale)}
          </Button>
        </div>
      )}

      {/* Active/Recent Caption Transcription Operation Panel */}
      {(captionJob !== null || captionBusyError !== null) && (
        <OperationPanel
          locale={locale}
          job={captionJob}
          liveEvent={captionLiveEvent}
          busyError={captionBusyError}
          onCancelJob={onCancelCaptions}
          onRetryJob={async () => {
            await onGenerateCaptions();
          }}
          onNavigateDiagnostics={onOpenDiagnostics}
        />
      )}

      {/* One-time profanity / manual edit reminder */}
      {!profanityDismissed && captions.words.length > 0 && (
        <div
          data-testid="captions-profanity-hint"
          className="bg-kw-raised border border-kw-border-subtle rounded-kw-md px-3 py-2 flex items-start justify-between gap-2 text-kw-text-muted text-[11px]"
        >
          <span>{t('editor.captions.profanityHint', undefined, locale)}</span>
          <Button
            variant="secondary"
            size="28"
            data-testid="btn-dismiss-profanity-hint"
            onClick={handleDismissProfanity}
          >
            {t('editor.captions.dismissHint', undefined, locale)}
          </Button>
        </div>
      )}

      {/* Empty state */}
      {captions.words.length === 0 && !isJobRunning && (
        <p data-testid="captions-empty-state" className="text-kw-text-muted text-[12px] py-1">
          {t('editor.captions.emptyState', undefined, locale)}
        </p>
      )}

      {/* Style Presets & Controls (Available anytime) */}
      <div className="border-t border-kw-border-subtle pt-3 space-y-3">
        <div className="space-y-2">
          <span className="block text-[12px] font-medium text-kw-text">
            {t('editor.captions.styleTitle', undefined, locale)}
          </span>
          <div className="flex items-center gap-1.5">
            {(
              [
                ['bersih', 'editor.captions.presetBersih'],
                ['tebal', 'editor.captions.presetTebal'],
                ['kotak', 'editor.captions.presetKotak'],
              ] as [CaptionStylePresetId, string][]
            ).map(([presetId, key]) => (
              <Button
                key={presetId}
                variant="secondary"
                size="28"
                data-testid={`btn-preset-${presetId}`}
                disabled={editingDisabled}
                onClick={() => onDispatch({ type: 'applyCaptionPreset', preset: presetId })}
              >
                {t(key, undefined, locale)}
              </Button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5 text-kw-text-muted">
          <label className="space-y-1 col-span-2">
            <span className="block text-[11px]">
              {t('editor.captions.fontLabel', undefined, locale)}
            </span>
            <select
              data-testid="select-caption-font"
              disabled={editingDisabled}
              value={captions.style.fontFamily}
              onChange={(ev) =>
                onDispatch({
                  type: 'setCaptionStyle',
                  patch: { fontFamily: ev.target.value as CaptionStyle['fontFamily'] },
                })
              }
              className="w-full h-8 bg-kw-bg border border-kw-border rounded-kw-sm px-2 text-kw-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-kw-accent"
            >
              {FONT_OPTIONS.map((font) => (
                <option key={font} value={font}>
                  {font}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1 col-span-2">
            <span className="block text-[11px] font-mono kw-tnum">
              {t(
                'editor.captions.fontSizeLabel',
                { pct: captions.style.fontSizePct.toFixed(1) },
                locale
              )}
            </span>
            <input
              type="range"
              data-testid="slider-caption-size"
              disabled={editingDisabled}
              min={2.5}
              max={8.0}
              step={0.25}
              value={captions.style.fontSizePct}
              onChange={(ev) =>
                onDispatch({
                  type: 'setCaptionStyle',
                  patch: { fontSizePct: Number(ev.target.value) },
                  coalesceKey: 'caption-size',
                })
              }
              className="w-full accent-kw-accent"
            />
          </label>

          <label className="space-y-1">
            <span className="block text-[11px]">
              {t('editor.captions.animationLabel', undefined, locale)}
            </span>
            <select
              data-testid="select-caption-animation"
              disabled={editingDisabled}
              value={captions.style.animation}
              onChange={(ev) =>
                onDispatch({
                  type: 'setCaptionStyle',
                  patch: { animation: ev.target.value as CaptionStyle['animation'] },
                })
              }
              className="w-full h-8 bg-kw-bg border border-kw-border rounded-kw-sm px-2 text-kw-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-kw-accent"
            >
              <option value="none">{t('editor.captions.animNone', undefined, locale)}</option>
              <option value="phrase">{t('editor.captions.animPhrase', undefined, locale)}</option>
              <option value="word_highlight">
                {t('editor.captions.animWordHighlight', undefined, locale)}
              </option>
            </select>
          </label>

          <label className="space-y-1">
            <span className="block text-[11px]">
              {t('editor.captions.positionLabel', undefined, locale)}
            </span>
            <select
              data-testid="select-caption-anchor"
              disabled={editingDisabled}
              value={captions.style.positionAnchor}
              onChange={(ev) =>
                onDispatch({
                  type: 'setCaptionStyle',
                  patch: {
                    positionAnchor: ev.target.value as CaptionStyle['positionAnchor'],
                  },
                })
              }
              className="w-full h-8 bg-kw-bg border border-kw-border rounded-kw-sm px-2 text-kw-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-kw-accent"
            >
              <option value="top">{t('editor.captions.anchorTop', undefined, locale)}</option>
              <option value="center">{t('editor.captions.anchorCenter', undefined, locale)}</option>
              <option value="bottom">{t('editor.captions.anchorBottom', undefined, locale)}</option>
            </select>
          </label>

          <label className="space-y-1">
            <span className="block text-[11px] font-mono kw-tnum">
              {t(
                'editor.captions.offsetYLabel',
                { pct: captions.style.offsetYPct.toFixed(0) },
                locale
              )}
            </span>
            <input
              type="range"
              data-testid="slider-caption-offset-y"
              disabled={editingDisabled || captions.style.positionAnchor === 'center'}
              min={10}
              max={42}
              step={1}
              value={captions.style.offsetYPct}
              onChange={(ev) =>
                onDispatch({
                  type: 'setCaptionStyle',
                  patch: { offsetYPct: Number(ev.target.value) },
                  coalesceKey: 'caption-offset-y',
                })
              }
              className="w-full accent-kw-accent"
            />
          </label>

          <label className="space-y-1">
            <span className="block text-[11px] font-mono kw-tnum">
              {t(
                'editor.captions.outlinePxLabel',
                { px: captions.style.outlinePx.toFixed(1) },
                locale
              )}
            </span>
            <input
              type="range"
              data-testid="slider-caption-outline"
              disabled={editingDisabled}
              min={0}
              max={10}
              step={0.5}
              value={captions.style.outlinePx}
              onChange={(ev) =>
                onDispatch({
                  type: 'setCaptionStyle',
                  patch: { outlinePx: Number(ev.target.value) },
                  coalesceKey: 'caption-outline',
                })
              }
              className="w-full accent-kw-accent"
            />
          </label>

          <label className="flex items-center gap-2 text-[11px]">
            <input
              type="color"
              data-testid="color-caption-text"
              disabled={editingDisabled}
              value={captions.style.color}
              onChange={(ev) =>
                onDispatch({
                  type: 'setCaptionStyle',
                  patch: { color: ev.target.value.toUpperCase() },
                })
              }
              className="h-6 w-7 rounded-kw-sm border border-kw-border bg-transparent"
            />
            <span>{t('editor.captions.colorLabel', undefined, locale)}</span>
          </label>

          <label className="flex items-center gap-2 text-[11px]">
            <input
              type="color"
              data-testid="color-caption-outline"
              disabled={editingDisabled}
              value={captions.style.outlineColor}
              onChange={(ev) =>
                onDispatch({
                  type: 'setCaptionStyle',
                  patch: { outlineColor: ev.target.value.toUpperCase() },
                })
              }
              className="h-6 w-7 rounded-kw-sm border border-kw-border bg-transparent"
            />
            <span>{t('editor.captions.outlineColorLabel', undefined, locale)}</span>
          </label>

          <label className="flex items-center gap-2 text-[11px] col-span-2">
            <input
              type="color"
              data-testid="color-caption-highlight"
              disabled={editingDisabled}
              value={captions.style.highlightColor}
              onChange={(ev) =>
                onDispatch({
                  type: 'setCaptionStyle',
                  patch: { highlightColor: ev.target.value.toUpperCase() },
                })
              }
              className="h-6 w-7 rounded-kw-sm border border-kw-border bg-transparent"
            />
            <span>{t('editor.captions.highlightColorLabel', undefined, locale)}</span>
          </label>

          <label className="space-y-1">
            <span className="block text-[11px]">
              {t('editor.captions.maxWordsLabel', undefined, locale)}
            </span>
            <input
              type="number"
              data-testid="input-caption-max-words"
              disabled={editingDisabled}
              min={1}
              max={10}
              value={captions.style.maxWordsPerLine}
              onChange={(ev) =>
                onDispatch({
                  type: 'setCaptionStyle',
                  patch: { maxWordsPerLine: Number(ev.target.value) },
                })
              }
              className="w-full h-8 bg-kw-bg border border-kw-border rounded-kw-sm px-2 text-kw-text font-mono kw-tnum"
            />
          </label>

          <label className="space-y-1">
            <span className="block text-[11px]">
              {t('editor.captions.maxLinesLabel', undefined, locale)}
            </span>
            <select
              data-testid="select-caption-max-lines"
              disabled={editingDisabled}
              value={captions.style.maxLines}
              onChange={(ev) =>
                onDispatch({
                  type: 'setCaptionStyle',
                  patch: { maxLines: Number(ev.target.value) as 1 | 2 | 3 },
                })
              }
              className="w-full h-8 bg-kw-bg border border-kw-border rounded-kw-sm px-2 text-kw-text font-mono kw-tnum"
            >
              {([1, 2, 3] as const).map((n) => (
                <option key={n} value={n}>
                  {String(n)}
                </option>
              ))}
            </select>
          </label>

          <div className="col-span-2 flex flex-wrap gap-3 pt-1">
            <label className="inline-flex items-center gap-1.5 cursor-pointer text-[11px]">
              <input
                type="checkbox"
                data-testid="toggle-caption-shadow"
                disabled={editingDisabled}
                checked={captions.style.shadow}
                onChange={(ev) =>
                  onDispatch({
                    type: 'setCaptionStyle',
                    patch: { shadow: ev.target.checked },
                  })
                }
                className="rounded-kw-sm accent-kw-accent"
              />
              <span>{t('editor.captions.shadowToggle', undefined, locale)}</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer text-[11px]">
              <input
                type="checkbox"
                data-testid="toggle-caption-uppercase"
                disabled={editingDisabled}
                checked={captions.style.uppercase}
                onChange={(ev) =>
                  onDispatch({
                    type: 'setCaptionStyle',
                    patch: { uppercase: ev.target.checked },
                  })
                }
                className="rounded-kw-sm accent-kw-accent"
              />
              <span>{t('editor.captions.uppercaseToggle', undefined, locale)}</span>
            </label>
          </div>
        </div>

        {showDtwFallbackNotice && (
          <p data-testid="captions-dtw-fallback-note" className="text-[11px] text-kw-warning">
            {t('editor.captions.dtwFallbackNote', undefined, locale)}
          </p>
        )}

        <p className="text-[11px] text-kw-text-muted leading-4">
          {t('editor.captions.emojiNote', undefined, locale)} ·{' '}
          {t('editor.captions.previewMethodNote', undefined, locale)}
        </p>

        {/* Accurate 5-second FFmpeg/libass render preview action */}
        <Button
          variant="secondary"
          size="32"
          data-testid="btn-accurate-preview"
          loading={accuratePreviewLoading}
          disabled={editingDisabled || accuratePreviewLoading || captions.words.length === 0}
          onClick={() => void onRunAccuratePreview()}
          className="w-full"
        >
          {accuratePreviewLoading
            ? t('editor.captions.accuratePreviewLoading', undefined, locale)
            : t('editor.captions.accuratePreviewButton', undefined, locale)}
        </Button>

        {accuratePreviewError && (
          <Banner
            testId="captions-accurate-preview-error"
            locale={locale}
            error={toErrorBannerModel(accuratePreviewError, locale)}
            onOpenDiagnostics={onOpenDiagnostics}
          />
        )}

        <Dialog
          open={Boolean(accuratePreviewOutcome && accuratePreviewUrl)}
          onClose={onCloseAccuratePreview}
          locale={locale}
          maxWidthClass="max-w-xs"
          data-testid="captions-accurate-preview-player"
          title={t('editor.captions.accuratePreviewTitle', undefined, locale)}
          footer={
            <Button
              variant="secondary"
              size="32"
              data-testid="btn-close-accurate-preview"
              onClick={onCloseAccuratePreview}
            >
              {t('editor.captions.accuratePreviewClose', undefined, locale)}
            </Button>
          }
        >
          {accuratePreviewUrl && (
            <video
              controls
              autoPlay
              src={accuratePreviewUrl}
              className="w-48 aspect-[9/16] mx-auto rounded-kw-md border border-kw-border bg-kw-bg"
            />
          )}
        </Dialog>
      </div>

      {/* Words & Lines Results Editor (windowed/virtualized for large transcripts) */}
      {captions.words.length > 0 && (
        <div className="border-t border-kw-border-subtle pt-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="font-semibold text-kw-text">
                {t('editor.captions.wordsTitle', { count: String(captions.words.length) }, locale)}
              </span>
              <span className="block text-[11px] text-kw-text-muted">
                {t('editor.captions.clickToSeekHint', undefined, locale)}
              </span>
            </div>
            {captions.edits.length > 0 && (
              <Button
                variant="ghost"
                size="28"
                data-testid="btn-reset-all-caption-edits"
                disabled={editingDisabled}
                onClick={() => onDispatch({ type: 'resetAllCaptionEdits' })}
              >
                {t('editor.captions.resetAllButton', undefined, locale)}
              </Button>
            )}
          </div>

          <div
            data-testid="captions-word-list"
            onScroll={(ev: UIEvent<HTMLDivElement>) => setScrollTop(ev.currentTarget.scrollTop)}
            className="max-h-64 overflow-y-auto pr-1 border border-kw-border-subtle rounded-kw-md p-2 bg-kw-bg"
          >
            {topPadPx > 0 && <div style={{ height: `${topPadPx}px` }} aria-hidden="true" />}
            <div className="space-y-2">
              {visibleCues.map((cue, localIdx) => {
                const cueIdx = visibleStart + localIdx;
                return (
                  <div
                    key={`cue-${cueIdx}-${cue.t0}`}
                    className="border border-kw-border-subtle rounded-kw-sm p-2 bg-kw-surface space-y-1.5"
                  >
                    <div className="flex items-center justify-between text-[10px] text-kw-text-muted font-mono kw-tnum">
                      <button
                        type="button"
                        onClick={() => onSeekToOutputMs(cue.t0)}
                        className="hover:text-kw-accent underline decoration-dotted"
                      >
                        {formatTimecodeMs(cue.t0)}
                      </button>
                      <span>{formatTimecodeMs(cue.t1)}</span>
                    </div>
                    <div className="space-y-1">
                      {cue.lines.map((line, lineIdx) => (
                        <div
                          key={`line-${cueIdx}-${lineIdx}`}
                          className="flex flex-wrap gap-1.5 items-center"
                        >
                          {line.words.map((w) => {
                            const isActive = playheadOutputMs >= w.t0 && playheadOutputMs <= w.t1;
                            const isEdited = captions.edits.some(
                              (e) => e.wordId === w.id || e.insertedAfter === w.id
                            );
                            return (
                              <div
                                key={w.id}
                                data-testid={`caption-word-item-${w.id}`}
                                className={`flex flex-wrap items-center gap-1 rounded-kw-sm border px-1.5 py-1 ${
                                  isActive
                                    ? 'border-kw-accent bg-kw-accent-weak'
                                    : 'border-kw-border-subtle bg-kw-raised/60'
                                }`}
                              >
                                <button
                                  type="button"
                                  data-testid={`btn-seek-word-${w.id}`}
                                  onClick={() => onSeekToOutputMs(w.t0)}
                                  className="font-mono kw-tnum text-[10px] text-kw-text-muted hover:text-kw-accent"
                                >
                                  {formatTimecodeMs(w.t0)}
                                </button>
                                <input
                                  type="text"
                                  data-testid={`input-word-text-${w.id}`}
                                  aria-label={t('editor.captions.editWordAria', undefined, locale)}
                                  disabled={editingDisabled}
                                  value={w.text}
                                  onChange={(ev) =>
                                    onDispatch({
                                      type: 'editCaptionWordText',
                                      wordId: w.id,
                                      text: ev.target.value,
                                      coalesceKey: `edit-word-${w.id}`,
                                    })
                                  }
                                  className="w-20 bg-kw-bg border border-kw-border rounded-kw-sm px-1.5 py-0.5 text-kw-text text-[11px]"
                                />
                                <button
                                  type="button"
                                  data-testid={`btn-nudge-minus-${w.id}`}
                                  aria-label={t(
                                    'editor.captions.nudgeMinusAria',
                                    undefined,
                                    locale
                                  )}
                                  disabled={editingDisabled}
                                  onClick={() =>
                                    onDispatch({
                                      type: 'nudgeCaptionWordTiming',
                                      wordId: w.id,
                                      deltaMs: -50,
                                      coalesceKey: `nudge-${w.id}`,
                                    })
                                  }
                                  className="px-1 rounded-kw-sm bg-kw-raised hover:bg-kw-border text-kw-text text-[10px]"
                                >
                                  ←
                                </button>
                                <button
                                  type="button"
                                  data-testid={`btn-nudge-plus-${w.id}`}
                                  aria-label={t('editor.captions.nudgePlusAria', undefined, locale)}
                                  disabled={editingDisabled}
                                  onClick={() =>
                                    onDispatch({
                                      type: 'nudgeCaptionWordTiming',
                                      wordId: w.id,
                                      deltaMs: 50,
                                      coalesceKey: `nudge-${w.id}`,
                                    })
                                  }
                                  className="px-1 rounded-kw-sm bg-kw-raised hover:bg-kw-border text-kw-text text-[10px]"
                                >
                                  →
                                </button>
                                <button
                                  type="button"
                                  data-testid={`btn-split-word-${w.id}`}
                                  disabled={editingDisabled}
                                  onClick={() =>
                                    onDispatch({ type: 'splitCaptionWord', wordId: w.id })
                                  }
                                  className="px-1 rounded-kw-sm bg-kw-raised hover:bg-kw-border text-kw-text text-[10px]"
                                >
                                  {t('editor.captions.splitWordButton', undefined, locale)}
                                </button>
                                <button
                                  type="button"
                                  data-testid={`btn-merge-word-${w.id}`}
                                  disabled={editingDisabled}
                                  onClick={() =>
                                    onDispatch({ type: 'mergeCaptionWordWithNext', wordId: w.id })
                                  }
                                  className="px-1 rounded-kw-sm bg-kw-raised hover:bg-kw-border text-kw-text text-[10px]"
                                >
                                  {t('editor.captions.mergeNextButton', undefined, locale)}
                                </button>
                                {isEdited && (
                                  <button
                                    type="button"
                                    data-testid={`btn-reset-word-${w.id}`}
                                    disabled={editingDisabled}
                                    onClick={() =>
                                      onDispatch({ type: 'resetCaptionWord', wordId: w.id })
                                    }
                                    className="px-1 rounded-kw-sm bg-kw-warning-weak text-kw-warning text-[10px]"
                                  >
                                    {t('editor.captions.resetWordButton', undefined, locale)}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  data-testid={`btn-delete-word-${w.id}`}
                                  disabled={editingDisabled}
                                  onClick={() =>
                                    onDispatch({ type: 'deleteCaptionWord', wordId: w.id })
                                  }
                                  className="px-1 rounded-kw-sm bg-kw-danger-weak text-kw-danger text-[10px]"
                                >
                                  {t('editor.captions.deleteWordButton', undefined, locale)}
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
            {bottomPadPx > 0 && <div style={{ height: `${bottomPadPx}px` }} aria-hidden="true" />}
          </div>
        </div>
      )}
    </div>
  );
}
