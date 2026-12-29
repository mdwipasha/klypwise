import { SupportedLocale, t } from '@klypwise/i18n';
import { Maximize2, Minus, Plus } from 'lucide-react';
import {
  KeyboardEvent as ReactKeyboardEvent,
  MouseEvent as ReactMouseEvent,
  WheelEvent as ReactWheelEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { formatFrameTimecodeMs } from '../editor/frameMath';
import { ThumbnailProgressEvent } from '../ipc/bindings';
import { Button, Chip, IconButton } from '../ui';
import { formatEtaDisplay } from '../utils/etaFormat';

export type FilmstripStatus = 'idle' | 'generating' | 'ready' | 'cancelled' | 'error';

export interface EditorTimelineProps {
  locale: SupportedLocale;
  sourceDurationMs: number;
  handleBeforeMs: number;
  handleAfterMs: number;
  inMs: number;
  outMs: number;
  playheadMs: number;
  maxClipSeconds: number;
  filmstripFrames: string[];
  filmstripStatus: FilmstripStatus;
  filmstripProgress: ThumbnailProgressEvent | null;
  onSeek: (ms: number) => void;
  onDragTrim: (nextInMs: number, nextOutMs: number, coalesceKey?: string) => void;
  onSetInAtPlayhead: () => void;
  onSetOutAtPlayhead: () => void;
  onNudgeFrame: (edge: 'in' | 'out', deltaFrames: number) => void;
  onNudgeSecond: (edge: 'in' | 'out', deltaSeconds: number) => void;
  onCancelFilmstrip: () => void;
  onRetryFilmstrip: () => void;
  editingDisabled?: boolean;
  zoom?: number;
  onZoomChange?: (nextZoom: number) => void;
  heightPx?: number;
  onHeightChange?: (nextHeightPx: number) => void;
}

type DragTarget = 'playhead' | 'in' | 'out' | null;

const MIN_TIMELINE_ZOOM = 1;
const MAX_TIMELINE_ZOOM = 8;

function formatRulerTick(ms: number): string {
  const totalSec = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function EditorTimeline({
  locale,
  sourceDurationMs,
  handleBeforeMs,
  handleAfterMs,
  inMs,
  outMs,
  playheadMs,
  maxClipSeconds,
  filmstripFrames,
  filmstripStatus,
  filmstripProgress,
  onSeek,
  onDragTrim,
  onSetInAtPlayhead,
  onSetOutAtPlayhead,
  onNudgeFrame,
  onNudgeSecond,
  onCancelFilmstrip,
  onRetryFilmstrip,
  editingDisabled = false,
  zoom: controlledZoom,
  onZoomChange,
  heightPx,
  onHeightChange,
}: EditorTimelineProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [internalZoom, setInternalZoom] = useState(1);
  const [dragTarget, setDragTarget] = useState<DragTarget>(null);
  const inMsRef = useRef(inMs);
  const outMsRef = useRef(outMs);
  inMsRef.current = inMs;
  outMsRef.current = outMs;

  const zoom = controlledZoom ?? internalZoom;
  const setZoom = (next: number) => {
    const clamped = Math.max(
      MIN_TIMELINE_ZOOM,
      Math.min(MAX_TIMELINE_ZOOM, Number(next.toFixed(2)))
    );
    if (onZoomChange) onZoomChange(clamped);
    else setInternalZoom(clamped);
  };

  const totalMs = Math.max(1, sourceDurationMs);
  const selectedMs = Math.max(0, outMs - inMs);
  const exceedsMaxClip = selectedMs > maxClipSeconds * 1000;

  const toPct = (ms: number): number => Math.min(100, Math.max(0, (ms / totalMs) * 100));
  const inPct = toPct(inMs);
  const outPct = toPct(outMs);
  const playheadPct = toPct(playheadMs);
  const handleBeforePct = toPct(handleBeforeMs);
  const handleAfterStartPct = toPct(Math.max(0, totalMs - handleAfterMs));
  const placeholderCount = Math.min(24, Math.max(6, Math.round(totalMs / 2000)));

  const rulerTicks = useMemo(() => {
    const tickCount = Math.min(12, Math.max(4, Math.round(6 * zoom)));
    return Array.from({ length: tickCount + 1 }, (_, idx) => {
      const ratio = idx / tickCount;
      return { pct: ratio * 100, label: formatRulerTick(ratio * totalMs) };
    });
  }, [totalMs, zoom]);

  const clientXToMs = (clientX: number): number => {
    const el = trackRef.current;
    if (!el) return playheadMs;
    const rect = el.getBoundingClientRect();
    const width = Math.max(1, rect.width);
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / width));
    return Math.round(ratio * totalMs);
  };

  useEffect(() => {
    if (!dragTarget) return undefined;

    const handleMove = (ev: MouseEvent) => {
      const targetMs = clientXToMs(ev.clientX);
      if (dragTarget === 'playhead') {
        onSeek(targetMs);
      } else if (dragTarget === 'in' && !editingDisabled) {
        onDragTrim(targetMs, outMsRef.current, 'timeline-drag-in');
      } else if (dragTarget === 'out' && !editingDisabled) {
        onDragTrim(inMsRef.current, targetMs, 'timeline-drag-out');
      }
    };

    const handleUp = () => {
      setDragTarget(null);
    };

    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);
    return () => {
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
    };
  });

  const handleTrackMouseDown = (ev: ReactMouseEvent<HTMLDivElement>) => {
    if (ev.button !== 0) return;
    ev.preventDefault();
    setDragTarget('playhead');
    onSeek(clientXToMs(ev.clientX));
  };

  const handleWheelZoom = (ev: ReactWheelEvent<HTMLDivElement>) => {
    if (!ev.ctrlKey && !ev.metaKey) return;
    ev.preventDefault();
    const factor = ev.deltaY < 0 ? 1.25 : 0.8;
    setZoom(zoom * factor);
  };

  const handleFitSelection = () => {
    const span = Math.max(1000, outMs - inMs);
    const nextZoom = Math.min(MAX_TIMELINE_ZOOM, Math.max(1, totalMs / (span * 1.25)));
    setZoom(nextZoom);
    const container = scrollRef.current;
    if (container && container.scrollWidth > container.clientWidth) {
      const centerRatio = (inMs + outMs) / 2 / totalMs;
      container.scrollLeft = Math.max(
        0,
        centerRatio * container.scrollWidth - container.clientWidth / 2
      );
    }
  };

  const handleHandleKeyDown = (edge: 'in' | 'out') => (ev: ReactKeyboardEvent<HTMLDivElement>) => {
    if (editingDisabled) return;
    if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') return;
    ev.preventDefault();
    ev.stopPropagation();
    const dir = ev.key === 'ArrowRight' ? 1 : -1;
    if (ev.shiftKey) {
      onNudgeSecond(edge, dir);
    } else {
      onNudgeFrame(edge, dir);
    }
  };

  const handleResizeStart = (ev: ReactMouseEvent<HTMLDivElement>) => {
    if (!onHeightChange || !heightPx) return;
    ev.preventDefault();
    const startY = ev.clientY;
    const startH = heightPx;
    const onMove = (m: MouseEvent) => {
      const next = Math.max(120, Math.min(280, Math.round(startH + (startY - m.clientY))));
      onHeightChange(next);
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const etaLabel =
    filmstripProgress && filmstripProgress.eta_seconds !== null
      ? formatEtaDisplay(
          {
            seconds: filmstripProgress.eta_seconds,
            lowSeconds: filmstripProgress.eta_seconds,
            highSeconds: filmstripProgress.eta_seconds,
            confidence: 'medium',
          },
          locale,
          false
        )
      : t('job.etaCalculating', undefined, locale);

  return (
    <section
      data-testid="editor-timeline-shell"
      style={heightPx ? { minHeight: `${heightPx}px` } : undefined}
      className="relative bg-kw-sidebar border-t border-kw-border-subtle px-4 py-2.5 flex flex-col gap-2 select-none"
    >
      {/* Top resize drag edge (120–280 px) */}
      {onHeightChange && heightPx && (
        <div
          role="separator"
          aria-orientation="horizontal"
          aria-label={t('editor.trim.resizeAria', undefined, locale)}
          data-testid="timeline-resize-handle"
          onMouseDown={handleResizeStart}
          className="absolute inset-x-0 -top-1 h-2 cursor-ns-resize hover:bg-kw-accent/30 transition-colors duration-kw-fast"
        />
      )}

      {/* Top metadata & zoom bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] leading-4">
        <div className="flex flex-wrap items-center gap-3 font-mono kw-tnum text-kw-text-muted">
          <span>
            {t('editor.trim.playheadLabel', undefined, locale)}{' '}
            <strong data-testid="editor-playhead-time" className="text-kw-text font-medium">
              {formatFrameTimecodeMs(playheadMs)}
            </strong>
          </span>
          <span>
            {t('editor.trim.inLabel', undefined, locale)}{' '}
            <strong data-testid="editor-in-time" className="text-kw-accent font-medium">
              {formatFrameTimecodeMs(inMs)}
            </strong>
          </span>
          <span>
            {t('editor.trim.outLabel', undefined, locale)}{' '}
            <strong data-testid="editor-out-time" className="text-kw-accent font-medium">
              {formatFrameTimecodeMs(outMs)}
            </strong>
          </span>
          <span>
            {t('editor.trim.selectedLabel', undefined, locale)}{' '}
            <strong
              data-testid="editor-selected-duration"
              className={
                exceedsMaxClip ? 'text-kw-warning font-medium' : 'text-kw-text font-medium'
              }
            >
              {formatFrameTimecodeMs(selectedMs)}
            </strong>
          </span>
          <span>
            {t('editor.trim.totalLabel', undefined, locale)}{' '}
            <strong data-testid="editor-total-duration" className="text-kw-text-muted font-medium">
              {formatFrameTimecodeMs(sourceDurationMs)}
            </strong>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {exceedsMaxClip && (
            <Chip tone="warning" dot data-testid="editor-max-clip-warning">
              {t('editor.trim.maxWarning', { maxSeconds: maxClipSeconds }, locale)}
            </Chip>
          )}

          {filmstripStatus === 'generating' && (
            <span data-testid="filmstrip-progress-label" className="text-kw-info mr-1">
              {filmstripProgress
                ? t(
                    'editor.filmstrip.generating',
                    { percent: Math.round(filmstripProgress.percent), eta: etaLabel },
                    locale
                  )
                : t('editor.filmstrip.preparing', undefined, locale)}
            </span>
          )}
          {filmstripStatus === 'generating' && (
            <Button
              variant="secondary"
              size="28"
              data-testid="filmstrip-cancel-button"
              onClick={onCancelFilmstrip}
            >
              {t('editor.filmstrip.cancel', undefined, locale)}
            </Button>
          )}
          {(filmstripStatus === 'cancelled' || filmstripStatus === 'error') && (
            <>
              <span data-testid="filmstrip-status-note" className="text-kw-text-muted">
                {filmstripStatus === 'cancelled'
                  ? t('editor.filmstrip.cancelled', undefined, locale)
                  : t('editor.filmstrip.unavailable', undefined, locale)}
              </span>
              <Button
                variant="secondary"
                size="28"
                data-testid="filmstrip-retry-button"
                onClick={onRetryFilmstrip}
              >
                {t('editor.filmstrip.retry', undefined, locale)}
              </Button>
            </>
          )}

          <div className="flex items-center gap-1 pl-1">
            <IconButton
              size="28"
              variant="ghost"
              data-testid="timeline-zoom-out"
              label={t('editor.trim.zoomOutAria', undefined, locale)}
              icon={<Minus size={13} strokeWidth={1.5} />}
              disabled={zoom <= MIN_TIMELINE_ZOOM}
              onClick={() => setZoom(zoom / 1.25)}
            />
            <span
              data-testid="timeline-zoom-label"
              className="w-10 text-center font-mono kw-tnum text-kw-text-muted"
            >
              {t('editor.trim.zoomLabel', { zoom: zoom.toFixed(1) }, locale)}
            </span>
            <IconButton
              size="28"
              variant="ghost"
              data-testid="timeline-zoom-in"
              label={t('editor.trim.zoomInAria', undefined, locale)}
              icon={<Plus size={13} strokeWidth={1.5} />}
              disabled={zoom >= MAX_TIMELINE_ZOOM}
              onClick={() => setZoom(zoom * 1.25)}
            />
            <Button
              variant="ghost"
              size="28"
              data-testid="timeline-fit-selection"
              leftIcon={<Maximize2 size={12} strokeWidth={1.5} />}
              onClick={handleFitSelection}
            >
              {t('editor.trim.fitSelection', undefined, locale)}
            </Button>
          </div>
        </div>
      </div>

      {/* Scrollable zoomable ruler + filmstrip track */}
      <div ref={scrollRef} onWheel={handleWheelZoom} className="w-full overflow-x-auto pb-0.5">
        <div
          style={{ width: `${Math.round(zoom * 100)}%`, minWidth: '100%' }}
          className="space-y-1"
        >
          {/* Mono time ruler */}
          <div
            aria-hidden="true"
            className="relative h-4 text-[10px] leading-4 font-mono kw-tnum text-kw-text-muted"
          >
            {rulerTicks.map((tick, idx) => (
              <span
                key={`${tick.label}-${idx}`}
                style={{ left: `${tick.pct}%` }}
                className={`absolute top-0 ${
                  idx === 0
                    ? ''
                    : idx === rulerTicks.length - 1
                      ? '-translate-x-full'
                      : '-translate-x-1/2'
                }`}
              >
                {tick.label}
              </span>
            ))}
          </div>

          {/* Interactive Timeline Track + Filmstrip + Handles + Playhead */}
          <div
            ref={trackRef}
            data-testid="editor-timeline-track"
            role="slider"
            aria-label={t('editor.trim.scrubAria', undefined, locale)}
            aria-valuemin={0}
            aria-valuemax={sourceDurationMs}
            aria-valuenow={Math.round(playheadMs)}
            aria-valuetext={formatFrameTimecodeMs(playheadMs)}
            tabIndex={0}
            onMouseDown={handleTrackMouseDown}
            className="relative h-14 rounded-kw-md border border-kw-border bg-kw-surface overflow-hidden cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-kw-accent"
          >
            {/* Thumbnail filmstrip background or placeholders */}
            <div
              data-testid="editor-filmstrip"
              className="absolute inset-0 flex items-stretch pointer-events-none"
            >
              {filmstripFrames.length > 0
                ? filmstripFrames.map((src, idx) => (
                    <img
                      key={`${src}-${idx}`}
                      src={src}
                      alt=""
                      data-testid="filmstrip-thumb-img"
                      className="h-full flex-1 min-w-0 object-cover opacity-80"
                    />
                  ))
                : Array.from({ length: placeholderCount }).map((_, idx) => (
                    <div
                      key={idx}
                      data-testid="filmstrip-placeholder"
                      className={`flex-1 border-r border-kw-border-subtle bg-kw-raised/40 ${
                        filmstripStatus === 'generating'
                          ? 'animate-pulse motion-reduce:animate-none'
                          : ''
                      }`}
                    />
                  ))}
            </div>

            {/* Handle margin shading before & after */}
            {handleBeforePct > 0 && (
              <div
                data-testid="timeline-handle-before"
                style={{ width: `${handleBeforePct}%` }}
                className="absolute inset-y-0 left-0 bg-kw-warning-weak border-r border-dashed border-kw-warning/60 pointer-events-none"
              />
            )}
            {handleAfterStartPct < 100 && (
              <div
                data-testid="timeline-handle-after"
                style={{ left: `${handleAfterStartPct}%`, right: 0 }}
                className="absolute inset-y-0 bg-kw-warning-weak border-l border-dashed border-kw-warning/60 pointer-events-none"
              />
            )}

            {/* Selected active clip range */}
            <div
              data-testid="timeline-selection-bar"
              style={{
                left: `${inPct}%`,
                width: `${Math.max(0.5, outPct - inPct)}%`,
              }}
              className="absolute inset-y-0 border-y-2 border-kw-accent bg-kw-accent-weak pointer-events-none"
            />

            {/* In Trim Handle */}
            <div
              data-testid="timeline-handle-in"
              role="slider"
              aria-label={t('editor.trim.handleInAria', undefined, locale)}
              aria-valuemin={0}
              aria-valuemax={outMs}
              aria-valuenow={Math.round(inMs)}
              aria-valuetext={formatFrameTimecodeMs(inMs)}
              tabIndex={0}
              style={{ left: `${inPct}%` }}
              onKeyDown={handleHandleKeyDown('in')}
              onMouseDown={(ev) => {
                if (editingDisabled) return;
                ev.stopPropagation();
                ev.preventDefault();
                setDragTarget('in');
              }}
              className={`absolute inset-y-0 -ml-1.5 w-3 bg-kw-accent z-10 flex items-center justify-center rounded-l-kw-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-kw-text ${
                editingDisabled
                  ? 'opacity-50 cursor-not-allowed'
                  : 'hover:bg-kw-accent-hover cursor-ew-resize'
              }`}
            >
              <span className="w-0.5 h-5 bg-kw-on-accent rounded-kw-full" />
            </div>

            {/* Out Trim Handle */}
            <div
              data-testid="timeline-handle-out"
              role="slider"
              aria-label={t('editor.trim.handleOutAria', undefined, locale)}
              aria-valuemin={inMs}
              aria-valuemax={sourceDurationMs}
              aria-valuenow={Math.round(outMs)}
              aria-valuetext={formatFrameTimecodeMs(outMs)}
              tabIndex={0}
              style={{ left: `${outPct}%` }}
              onKeyDown={handleHandleKeyDown('out')}
              onMouseDown={(ev) => {
                if (editingDisabled) return;
                ev.stopPropagation();
                ev.preventDefault();
                setDragTarget('out');
              }}
              className={`absolute inset-y-0 -ml-1.5 w-3 bg-kw-accent z-10 flex items-center justify-center rounded-r-kw-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-kw-text ${
                editingDisabled
                  ? 'opacity-50 cursor-not-allowed'
                  : 'hover:bg-kw-accent-hover cursor-ew-resize'
              }`}
            >
              <span className="w-0.5 h-5 bg-kw-on-accent rounded-kw-full" />
            </div>

            {/* Playhead Needle */}
            <div
              data-testid="timeline-playhead"
              style={{ left: `${playheadPct}%` }}
              className="absolute inset-y-0 -ml-px w-0.5 bg-kw-text z-20 pointer-events-none"
            >
              <div className="w-2 h-2 -ml-[3px] bg-kw-text rotate-45 -mt-0.5" />
            </div>
          </div>
        </div>
      </div>

      {/* Compact trim buttons & frame nudge controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex flex-wrap items-center gap-1">
          <Button
            variant="secondary"
            size="28"
            data-testid="btn-set-in"
            disabled={editingDisabled}
            onClick={onSetInAtPlayhead}
          >
            {t('editor.trim.setIn', undefined, locale)}
          </Button>
          <Button
            variant="ghost"
            size="28"
            data-testid="nudge-in-minus-sec"
            disabled={editingDisabled}
            onClick={() => onNudgeSecond('in', -1)}
            className="font-mono kw-tnum"
          >
            {t('editor.trim.nudgeInMinusSec', undefined, locale)}
          </Button>
          <Button
            variant="ghost"
            size="28"
            data-testid="nudge-in-minus-frame"
            disabled={editingDisabled}
            onClick={() => onNudgeFrame('in', -1)}
            className="font-mono kw-tnum"
          >
            {t('editor.trim.nudgeInMinusFrame', undefined, locale)}
          </Button>
          <Button
            variant="ghost"
            size="28"
            data-testid="nudge-in-plus-frame"
            disabled={editingDisabled}
            onClick={() => onNudgeFrame('in', 1)}
            className="font-mono kw-tnum"
          >
            {t('editor.trim.nudgeInPlusFrame', undefined, locale)}
          </Button>
          <Button
            variant="ghost"
            size="28"
            data-testid="nudge-in-plus-sec"
            disabled={editingDisabled}
            onClick={() => onNudgeSecond('in', 1)}
            className="font-mono kw-tnum"
          >
            {t('editor.trim.nudgeInPlusSec', undefined, locale)}
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-1">
          <Button
            variant="ghost"
            size="28"
            data-testid="nudge-out-minus-sec"
            disabled={editingDisabled}
            onClick={() => onNudgeSecond('out', -1)}
            className="font-mono kw-tnum"
          >
            {t('editor.trim.nudgeOutMinusSec', undefined, locale)}
          </Button>
          <Button
            variant="ghost"
            size="28"
            data-testid="nudge-out-minus-frame"
            disabled={editingDisabled}
            onClick={() => onNudgeFrame('out', -1)}
            className="font-mono kw-tnum"
          >
            {t('editor.trim.nudgeOutMinusFrame', undefined, locale)}
          </Button>
          <Button
            variant="ghost"
            size="28"
            data-testid="nudge-out-plus-frame"
            disabled={editingDisabled}
            onClick={() => onNudgeFrame('out', 1)}
            className="font-mono kw-tnum"
          >
            {t('editor.trim.nudgeOutPlusFrame', undefined, locale)}
          </Button>
          <Button
            variant="ghost"
            size="28"
            data-testid="nudge-out-plus-sec"
            disabled={editingDisabled}
            onClick={() => onNudgeSecond('out', 1)}
            className="font-mono kw-tnum"
          >
            {t('editor.trim.nudgeOutPlusSec', undefined, locale)}
          </Button>
          <Button
            variant="secondary"
            size="28"
            data-testid="btn-set-out"
            disabled={editingDisabled}
            onClick={onSetOutAtPlayhead}
          >
            {t('editor.trim.setOut', undefined, locale)}
          </Button>
        </div>
      </div>
    </section>
  );
}
