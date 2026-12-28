import { SupportedLocale, t } from '@klypwise/i18n';
import { ExternalLink, Info, Pause, Play, Repeat, RotateCcw } from 'lucide-react';
import {
  KeyboardEvent as ReactKeyboardEvent,
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { RegisteredCommand, useRegisterCommands } from '../commands/shortcutRegistry';
import {
  AppCommandError,
  commands,
  JobRecord,
  PreviewConfigResponse,
  ProjectRecord,
} from '../ipc/bindings';
import {
  Banner,
  Button,
  Panel,
  SegmentedControl,
  Switch,
  TimecodeInput,
  toErrorBannerModel,
} from '../ui';
import { BridgeFallbackInfo, BridgePreviewState } from '../utils/bridgeClient';
import { formatShortDurationUnit, roundDisplaySeconds } from '../utils/etaFormat';
import { formatDurationHms } from '../utils/format';
import {
  DEFAULT_RANGE_HANDLE_SECONDS,
  estimateDownloadSeconds,
  formatTimecodeInput,
  nudgeTimecode,
  validateClipRange,
} from '../utils/timecode';
import { BridgePlayer, BridgePlayerControls } from './BridgePlayer';

interface RangePickerViewProps {
  locale: SupportedLocale;
  project: ProjectRecord;
  previewConfig: PreviewConfigResponse;
  onBackHome: () => void;
  onOpenDiagnostics: () => void;
  onProjectUpdated: (project: ProjectRecord) => void;
  onStartGenerate?: (projectId: string) => Promise<JobRecord | null>;
  onNavigateDownloading?: (project: ProjectRecord, job: JobRecord) => void;
}

const DETAIL_WINDOW_PRESETS_MIN = [1, 5, 15, 60] as const;

function snapTenth(seconds: number, min: number, max: number): number {
  const rounded = Math.round(seconds * 10) / 10;
  return Math.max(min, Math.min(max, Number(rounded.toFixed(1))));
}

function formatEstimateParts(
  estimateSeconds: number,
  locale: SupportedLocale
): { point: string; range: string } {
  const pointSec = Number.isFinite(estimateSeconds) && estimateSeconds > 0 ? estimateSeconds : 10;
  const lowRaw = Math.max(1, pointSec * 0.85);
  const highRaw = Math.max(lowRaw, pointSec * 1.3);
  const pointText =
    pointSec < 10
      ? t('job.etaFewSeconds', undefined, locale)
      : formatShortDurationUnit(roundDisplaySeconds(pointSec), locale);
  const lowRounded = roundDisplaySeconds(lowRaw);
  const highRounded = Math.max(lowRounded, roundDisplaySeconds(highRaw));
  const rangeText =
    lowRounded < 60 && highRounded < 60
      ? `${lowRounded}–${highRounded} ${locale === 'id' ? 'dtk' : 's'}`
      : `${formatShortDurationUnit(lowRounded, locale)}–${formatShortDurationUnit(highRounded, locale)}`;
  const pointLabel =
    pointSec < 10
      ? pointText
      : t('range.downloadEstimateValue', { point: pointText, range: '' }, locale)
          .replace('()', '')
          .trim();
  return {
    point: pointLabel,
    range: `(${rangeText})`,
  };
}

function formatCompactMmSs(seconds: number): string {
  const whole = Math.max(0, Math.round(seconds));
  const h = Math.floor(whole / 3600);
  const m = Math.floor((whole % 3600) / 60);
  const s = whole % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

interface RangeBarProps {
  testId: string;
  ariaLabel: string;
  startAriaLabel: string;
  endAriaLabel: string;
  windowStart: number;
  windowEnd: number;
  videoDuration: number;
  rangeStart: number;
  rangeEnd: number;
  playhead: number;
  showPlayhead: boolean;
  onChangeStart: (sec: number) => void;
  onChangeEnd: (sec: number) => void;
  onSeek?: (sec: number) => void;
  heightClass?: string;
}

function RangeBar({
  testId,
  ariaLabel,
  startAriaLabel,
  endAriaLabel,
  windowStart,
  windowEnd,
  videoDuration,
  rangeStart,
  rangeEnd,
  playhead,
  showPlayhead,
  onChangeStart,
  onChangeEnd,
  onSeek,
  heightClass = 'h-12',
}: RangeBarProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef<'start' | 'end' | null>(null);

  const span = Math.max(1, windowEnd - windowStart);
  const toPct = (sec: number) => Math.max(0, Math.min(100, ((sec - windowStart) / span) * 100));
  const secFromClientX = (clientX: number): number | null => {
    if (!Number.isFinite(clientX)) return null;
    const el = trackRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return null;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    return snapTenth(windowStart + ratio * span, 0, videoDuration);
  };

  const handlePointerDownHandle =
    (which: 'start' | 'end') => (ev: ReactPointerEvent<HTMLButtonElement>) => {
      ev.preventDefault();
      ev.stopPropagation();
      draggingRef.current = which;
      if (typeof ev.currentTarget.setPointerCapture === 'function') {
        try {
          ev.currentTarget.setPointerCapture(ev.pointerId);
        } catch {
          // Synthetic jsdom pointer events may not register active pointer IDs
        }
      }
      const next = secFromClientX(ev.clientX);
      if (next !== null) {
        if (which === 'start') onChangeStart(next);
        else onChangeEnd(next);
      }
    };

  const handlePointerMoveHandle = (ev: ReactPointerEvent<HTMLButtonElement>) => {
    const which = draggingRef.current;
    if (!which) return;
    const next = secFromClientX(ev.clientX);
    if (next === null) return;
    if (which === 'start') onChangeStart(next);
    else onChangeEnd(next);
  };

  const handlePointerUpHandle = (ev: ReactPointerEvent<HTMLButtonElement>) => {
    if (draggingRef.current && typeof ev.currentTarget.releasePointerCapture === 'function') {
      try {
        ev.currentTarget.releasePointerCapture(ev.pointerId);
      } catch {
        // Ignore if not captured
      }
    }
    draggingRef.current = null;
  };

  const handleTrackClick = (ev: ReactMouseEvent<HTMLDivElement>) => {
    if (!onSeek || draggingRef.current) return;
    const next = secFromClientX(ev.clientX);
    if (next !== null) {
      onSeek(next);
    }
  };

  const handleSliderKeyDown =
    (which: 'start' | 'end') => (ev: ReactKeyboardEvent<HTMLButtonElement>) => {
      if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') return;
      ev.preventDefault();
      const step = ev.shiftKey ? 5 : 1;
      const delta = ev.key === 'ArrowRight' ? step : -step;
      if (which === 'start') {
        onChangeStart(snapTenth(rangeStart + delta, 0, videoDuration));
      } else {
        onChangeEnd(snapTenth(rangeEnd + delta, 0, videoDuration));
      }
    };

  const startPct = toPct(rangeStart);
  const endPct = toPct(rangeEnd);
  const playheadPct = toPct(playhead);
  const selectionVisible = rangeEnd >= windowStart && rangeStart <= windowEnd;
  const playheadVisible = showPlayhead && playhead >= windowStart && playhead <= windowEnd;

  return (
    <div className="space-y-1.5">
      <div
        ref={trackRef}
        data-testid={testId}
        aria-label={ariaLabel}
        onClick={handleTrackClick}
        className={`relative w-full ${heightClass} rounded-kw-lg bg-kw-surface border border-kw-border select-none overflow-visible ${onSeek ? 'cursor-pointer' : ''}`}
      >
        {selectionVisible && (
          <div
            data-testid={`${testId}-selection`}
            className="absolute top-1.5 bottom-1.5 rounded-kw-sm bg-kw-accent-weak border border-kw-accent pointer-events-none"
            style={{
              left: `${startPct}%`,
              width: `${Math.max(0.8, endPct - startPct)}%`,
            }}
          />
        )}

        {playheadVisible && (
          <div
            data-testid={`${testId}-playhead`}
            className="absolute top-0 bottom-0 w-0.5 bg-kw-text/90 pointer-events-none"
            style={{ left: `${playheadPct}%` }}
          />
        )}

        <button
          type="button"
          role="slider"
          aria-label={startAriaLabel}
          aria-valuemin={0}
          aria-valuemax={Math.round(videoDuration * 10) / 10}
          aria-valuenow={Math.round(rangeStart * 10) / 10}
          aria-valuetext={formatTimecodeInput(rangeStart)}
          data-testid={`${testId}-handle-start`}
          onPointerDown={handlePointerDownHandle('start')}
          onPointerMove={handlePointerMoveHandle}
          onPointerUp={handlePointerUpHandle}
          onPointerCancel={handlePointerUpHandle}
          onKeyDown={handleSliderKeyDown('start')}
          className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-8 rounded-kw-sm bg-kw-accent border border-kw-bg cursor-ew-resize focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-kw-accent focus-visible:ring-offset-2 focus-visible:ring-offset-kw-bg touch-none"
          style={{ left: `${startPct}%` }}
        />
        <button
          type="button"
          role="slider"
          aria-label={endAriaLabel}
          aria-valuemin={0}
          aria-valuemax={Math.round(videoDuration * 10) / 10}
          aria-valuenow={Math.round(rangeEnd * 10) / 10}
          aria-valuetext={formatTimecodeInput(rangeEnd)}
          data-testid={`${testId}-handle-end`}
          onPointerDown={handlePointerDownHandle('end')}
          onPointerMove={handlePointerMoveHandle}
          onPointerUp={handlePointerUpHandle}
          onPointerCancel={handlePointerUpHandle}
          onKeyDown={handleSliderKeyDown('end')}
          className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-8 rounded-kw-sm bg-kw-accent border border-kw-bg cursor-ew-resize focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-kw-accent focus-visible:ring-offset-2 focus-visible:ring-offset-kw-bg touch-none"
          style={{ left: `${endPct}%` }}
        />
      </div>

      <div className="flex justify-between text-[11px] leading-4 font-mono kw-tnum text-kw-text-muted">
        <span>{formatTimecodeInput(windowStart)}</span>
        <span>{formatTimecodeInput(windowEnd)}</span>
      </div>
    </div>
  );
}

export function RangePickerView({
  locale,
  project,
  previewConfig,
  onBackHome,
  onOpenDiagnostics,
  onProjectUpdated,
  onStartGenerate,
  onNavigateDownloading,
}: RangePickerViewProps) {
  const videoDuration = Math.max(1, project.duration_seconds);

  const initialStart = useMemo(() => {
    if (typeof project.range_start_ms === 'number' && project.range_start_ms >= 0) {
      return Math.min(videoDuration, project.range_start_ms / 1000);
    }
    if (
      typeof project.suggested_start_seconds === 'number' &&
      project.suggested_start_seconds >= 0
    ) {
      return Math.min(Math.max(0, videoDuration - 1), project.suggested_start_seconds);
    }
    return 0;
  }, [project.range_start_ms, project.suggested_start_seconds, videoDuration]);

  const initialEnd = useMemo(() => {
    if (typeof project.range_end_ms === 'number' && project.range_end_ms > initialStart * 1000) {
      return Math.min(videoDuration, project.range_end_ms / 1000);
    }
    const defaultWindow = Math.min(60, previewConfig.max_range_seconds);
    return Math.min(videoDuration, initialStart + defaultWindow);
  }, [initialStart, previewConfig.max_range_seconds, project.range_end_ms, videoDuration]);

  const [startSeconds, setStartSeconds] = useState<number>(() =>
    snapTenth(initialStart, 0, videoDuration)
  );
  const [endSeconds, setEndSeconds] = useState<number>(() =>
    snapTenth(initialEnd, 0, videoDuration)
  );
  const [currentTime, setCurrentTime] = useState<number>(initialStart);
  const [playerState, setPlayerState] = useState<BridgePreviewState>(
    project.preview_mode === 'embed' ? 'loading' : 'fallback'
  );
  const [bridgeRetryNonce, setBridgeRetryNonce] = useState<number>(0);
  const [isAdPlaying, setIsAdPlaying] = useState<boolean>(false);
  const [loopEnabled, setLoopEnabled] = useState<boolean>(false);
  const [forceTimecodeOnly, setForceTimecodeOnly] = useState<boolean>(false);
  const [fallbackInfo, setFallbackInfo] = useState<BridgeFallbackInfo | null>(() =>
    project.preview_mode === 'embed'
      ? null
      : {
          reason: 'playable_in_embed_false',
          errorCode: null,
          ytErrorCode: null,
          bridgeReadyMs: null,
          counterKind: 'fallback',
        }
  );
  const [detailWindowMinutes, setDetailWindowMinutes] = useState<number>(() =>
    videoDuration >= 3600 ? 5 : 1
  );
  const [autoFollowDetail, setAutoFollowDetail] = useState<boolean>(true);
  const [fixedDetailCenter, setFixedDetailCenter] = useState<number>(
    (initialStart + initialEnd) / 2
  );

  const [saveError, setSaveError] = useState<AppCommandError | null>(null);
  const [startingDownload, setStartingDownload] = useState<boolean>(false);
  const [generateError, setGenerateError] = useState<AppCommandError | null>(null);

  const playerRef = useRef<BridgePlayerControls | null>(null);
  const recordedInitialProbeModeRef = useRef<string | null>(null);

  useEffect(() => {
    const nextStart = snapTenth(initialStart, 0, videoDuration);
    const nextEnd = snapTenth(initialEnd, 0, videoDuration);
    setStartSeconds(nextStart);
    setEndSeconds(nextEnd);
    setCurrentTime(nextStart);
    setFixedDetailCenter((nextStart + nextEnd) / 2);
    setLoopEnabled(false);
    setSaveError(null);
    setGenerateError(null);
    if (project.preview_mode === 'embed') {
      setPlayerState('loading');
      setFallbackInfo(null);
    } else {
      setPlayerState('fallback');
      setFallbackInfo({
        reason: 'playable_in_embed_false',
        errorCode: null,
        ytErrorCode: null,
        bridgeReadyMs: null,
        counterKind: 'fallback',
      });
    }
  }, [initialEnd, initialStart, project.id, project.preview_mode, videoDuration]);

  useEffect(() => {
    if (project.preview_mode !== 'embed' && recordedInitialProbeModeRef.current !== project.id) {
      recordedInitialProbeModeRef.current = project.id;
      void commands
        .recordPreviewEvent({
          mode: 'timecode_only',
          bridge_ready_ms: null,
          fallback_reason: 'playable_in_embed_false',
          yt_error_code: null,
          counter_kind: 'fallback',
          record_error_code: null,
        })
        .catch(() => undefined);
    }
  }, [project.id, project.preview_mode]);

  const validation = useMemo(
    () =>
      validateClipRange({
        startSeconds,
        endSeconds,
        videoDurationSeconds: videoDuration,
        maxRangeSeconds: previewConfig.max_range_seconds,
      }),
    [endSeconds, previewConfig.max_range_seconds, startSeconds, videoDuration]
  );

  const isTimecodeOnlyActive = forceTimecodeOnly || fallbackInfo !== null;
  const playerControlsReady =
    !isTimecodeOnlyActive &&
    !isAdPlaying &&
    playerState !== 'loading' &&
    playerState !== 'fallback';

  const canRetryPreview =
    !forceTimecodeOnly &&
    fallbackInfo !== null &&
    (fallbackInfo.reason === 'ready_timeout' ||
      fallbackInfo.reason === 'yt_html5_error' ||
      fallbackInfo.reason === 'config_error_control' ||
      fallbackInfo.reason === 'protocol_mismatch');

  const isOwnerRestricted =
    fallbackInfo?.reason === 'playable_in_embed_false' || fallbackInfo?.reason === 'embed_disabled';

  const handleBridgeReady = useCallback((ms: number) => {
    void commands
      .recordPreviewEvent({
        mode: 'embed',
        bridge_ready_ms: ms,
        fallback_reason: null,
        yt_error_code: null,
        counter_kind: null,
        record_error_code: null,
      })
      .catch(() => undefined);
  }, []);

  const handleBridgeFallback = useCallback((info: BridgeFallbackInfo) => {
    setFallbackInfo(info);
    setPlayerState('fallback');
    setLoopEnabled(false);
    void commands
      .recordPreviewEvent({
        mode: 'timecode_only',
        bridge_ready_ms: info.bridgeReadyMs,
        fallback_reason: info.reason,
        yt_error_code: info.ytErrorCode,
        counter_kind: info.counterKind,
        record_error_code: info.errorCode,
      })
      .catch(() => undefined);
  }, []);

  const handleRetryPreview = () => {
    setFallbackInfo(null);
    setPlayerState('loading');
    setBridgeRetryNonce((prev) => prev + 1);
  };

  const handleToggleForceTimecodeOnly = (checked: boolean) => {
    setForceTimecodeOnly(checked);
    setLoopEnabled(false);
    if (checked) {
      void commands
        .recordPreviewEvent({
          mode: 'timecode_only',
          bridge_ready_ms: null,
          fallback_reason: 'forced_debug',
          yt_error_code: null,
          counter_kind: 'fallback',
          record_error_code: null,
        })
        .catch(() => undefined);
    }
  };

  const applyStartSeconds = useCallback(
    (sec: number) => {
      const clamped = snapTenth(sec, 0, Math.max(0, endSeconds - 0.1));
      setStartSeconds(clamped);
      if (autoFollowDetail) {
        setFixedDetailCenter((clamped + endSeconds) / 2);
      }
    },
    [autoFollowDetail, endSeconds]
  );

  const applyEndSeconds = useCallback(
    (sec: number) => {
      const clamped = snapTenth(sec, Math.min(videoDuration, startSeconds + 0.1), videoDuration);
      setEndSeconds(clamped);
      if (autoFollowDetail) {
        setFixedDetailCenter((startSeconds + clamped) / 2);
      }
    },
    [autoFollowDetail, startSeconds, videoDuration]
  );

  const handleStartInputCommit = useCallback(
    (sec: number) => {
      const clamped = snapTenth(sec, 0, videoDuration);
      setStartSeconds(clamped);
      if (autoFollowDetail) {
        setFixedDetailCenter((clamped + endSeconds) / 2);
      }
    },
    [autoFollowDetail, endSeconds, videoDuration]
  );

  const handleEndInputCommit = useCallback(
    (sec: number) => {
      const clamped = snapTenth(sec, 0, videoDuration);
      setEndSeconds(clamped);
      if (autoFollowDetail) {
        setFixedDetailCenter((startSeconds + clamped) / 2);
      }
    },
    [autoFollowDetail, startSeconds, videoDuration]
  );

  const nudgeStart = useCallback(
    (deltaSeconds: number) => {
      applyStartSeconds(nudgeTimecode(startSeconds, deltaSeconds, 0, videoDuration));
    },
    [applyStartSeconds, startSeconds, videoDuration]
  );

  const nudgeEnd = useCallback(
    (deltaSeconds: number) => {
      applyEndSeconds(nudgeTimecode(endSeconds, deltaSeconds, 0, videoDuration));
    },
    [applyEndSeconds, endSeconds, videoDuration]
  );

  const handleSetStartHere = useCallback(() => {
    if (!playerControlsReady) return;
    applyStartSeconds(currentTime);
  }, [applyStartSeconds, currentTime, playerControlsReady]);

  const handleSetEndHere = useCallback(() => {
    if (!playerControlsReady) return;
    applyEndSeconds(currentTime);
  }, [applyEndSeconds, currentTime, playerControlsReady]);

  const handleTogglePlayPause = useCallback(() => {
    if (isTimecodeOnlyActive || playerState === 'loading') return;
    if (playerState === 'playing') {
      playerRef.current?.pause();
    } else {
      playerRef.current?.play();
    }
  }, [isTimecodeOnlyActive, playerState]);

  const handleToggleLoopRange = useCallback(() => {
    if (!validation.valid || isTimecodeOnlyActive) return;
    if (loopEnabled) {
      setLoopEnabled(false);
      playerRef.current?.pause();
    } else {
      playerRef.current?.seek(validation.startSeconds);
      playerRef.current?.play();
      setLoopEnabled(true);
    }
  }, [isTimecodeOnlyActive, loopEnabled, validation]);

  const handleSeekOverview = useCallback(
    (sec: number) => {
      setCurrentTime(sec);
      if (!isTimecodeOnlyActive) {
        playerRef.current?.seek(sec);
      }
      if (autoFollowDetail) {
        setFixedDetailCenter(sec);
      }
    },
    [autoFollowDetail, isTimecodeOnlyActive]
  );

  const rangeCommands = useMemo<RegisteredCommand[]>(
    () => [
      {
        id: 'range.setStart',
        title: t('palette.rangeSetStart', undefined, locale),
        group: 'range',
        scope: 'range',
        shortcuts: [{ combo: 'I', display: 'I' }],
        enabled: playerControlsReady,
        run: handleSetStartHere,
      },
      {
        id: 'range.setEnd',
        title: t('palette.rangeSetEnd', undefined, locale),
        group: 'range',
        scope: 'range',
        shortcuts: [{ combo: 'O', display: 'O' }],
        enabled: playerControlsReady,
        run: handleSetEndHere,
      },
      {
        id: 'range.nudgeStartBack1',
        title: t('palette.rangeNudgeStartBack1', undefined, locale),
        group: 'range',
        scope: 'range',
        shortcuts: [{ combo: '[', display: '[' }],
        run: () => nudgeStart(-1),
      },
      {
        id: 'range.nudgeStartFwd1',
        title: t('palette.rangeNudgeStartFwd1', undefined, locale),
        group: 'range',
        scope: 'range',
        shortcuts: [{ combo: ']', display: ']' }],
        run: () => nudgeStart(1),
      },
      {
        id: 'range.nudgeStartBack5',
        title: t('palette.rangeNudgeStartBack5', undefined, locale),
        group: 'range',
        scope: 'range',
        shortcuts: [{ combo: 'Shift+[', display: 'Shift [' }],
        run: () => nudgeStart(-5),
      },
      {
        id: 'range.nudgeStartFwd5',
        title: t('palette.rangeNudgeStartFwd5', undefined, locale),
        group: 'range',
        scope: 'range',
        shortcuts: [{ combo: 'Shift+]', display: 'Shift ]' }],
        run: () => nudgeStart(5),
      },
      {
        id: 'range.playPause',
        title: t('palette.rangePlayPause', undefined, locale),
        group: 'range',
        scope: 'range',
        shortcuts: [{ combo: 'Space', display: 'Space' }],
        enabled: !isTimecodeOnlyActive && playerState !== 'loading',
        run: handleTogglePlayPause,
      },
      {
        id: 'range.toggleLoop',
        title: t('palette.rangeToggleLoop', undefined, locale),
        group: 'range',
        scope: 'range',
        shortcuts: [{ combo: 'L', display: 'L' }],
        enabled: validation.valid && !isTimecodeOnlyActive,
        run: handleToggleLoopRange,
      },
    ],
    [
      handleSetEndHere,
      handleSetStartHere,
      handleToggleLoopRange,
      handleTogglePlayPause,
      isTimecodeOnlyActive,
      locale,
      nudgeStart,
      playerControlsReady,
      playerState,
      validation.valid,
    ]
  );

  useRegisterCommands('range-picker', rangeCommands, { scopeWhenStandalone: 'range' });

  const handleStartDownloadPipeline = async () => {
    if (!validation.valid || startingDownload) return;
    setStartingDownload(true);
    setSaveError(null);
    setGenerateError(null);

    try {
      const startMs = Math.round(validation.startSeconds * 1000);
      const endMs = Math.round(validation.endSeconds * 1000);
      let updatedProject = project;

      if (
        project.range_start_ms !== startMs ||
        project.range_end_ms !== endMs ||
        project.status === 'probed'
      ) {
        const rangeRes = await commands.updateProjectRange(project.id, startMs, endMs);
        if (rangeRes.status !== 'ok') {
          setSaveError(rangeRes.error);
          return;
        }
        updatedProject = rangeRes.data;
        onProjectUpdated(updatedProject);
      }

      const startedJob = onStartGenerate
        ? await onStartGenerate(updatedProject.id)
        : await commands.startGenerateJob(updatedProject.id).then((res) => {
            if (res.status === 'ok') return res.data;
            setGenerateError(res.error);
            return null;
          });

      if (startedJob) {
        onNavigateDownloading?.(updatedProject, startedJob);
      }
    } catch (err) {
      setGenerateError({
        code: 'E_UNKNOWN',
        message_key: 'err.E_UNKNOWN.body',
        message: err instanceof Error ? err.message : String(err),
        detail: err instanceof Error ? err.message : String(err),
        disk_bounds: null,
      });
    } finally {
      setStartingDownload(false);
    }
  };

  const handleOpenInBrowser = async () => {
    await commands.openVideoInBrowser(project.id, startSeconds).catch(() => undefined);
  };

  const estimateSeconds = estimateDownloadSeconds(
    validation.valid ? validation.durationSeconds : 0,
    previewConfig.download_prior_rt_factor,
    previewConfig.download_prior_startup_seconds,
    DEFAULT_RANGE_HANDLE_SECONDS
  );
  const estimateParts = formatEstimateParts(estimateSeconds, locale);

  // Detail window math: center around selection when auto-follow is on, clamped to [0, videoDuration]
  const showDetailBar = videoDuration > 120;
  const detailSpanSeconds = Math.min(videoDuration, detailWindowMinutes * 60);
  const desiredCenter = autoFollowDetail ? (startSeconds + endSeconds) / 2 : fixedDetailCenter;
  const detailStart = Math.max(
    0,
    Math.min(videoDuration - detailSpanSeconds, desiredCenter - detailSpanSeconds / 2)
  );
  const detailEnd = Math.min(videoDuration, detailStart + detailSpanSeconds);

  const isMaxRangeExceeded = !validation.valid && validation.code === 'E_RANGE_TOO_LONG';

  return (
    <section
      className="py-2 space-y-4"
      data-testid="range-picker-view"
      aria-label={t('range.title', undefined, locale)}
    >
      {/* True config/unavailable error Banner (never normal mode switches) */}
      {fallbackInfo?.errorCode && (
        <Banner
          testId="preview-error-banner"
          locale={locale}
          error={toErrorBannerModel(
            {
              code: fallbackInfo.errorCode,
              message_key:
                fallbackInfo.errorCode === 'E_YT_UNAVAILABLE'
                  ? 'err.E_YT_UNAVAILABLE.deleted'
                  : 'err.E_PREVIEW_CONFIG.body',
              message: fallbackInfo.reason,
              detail: `reason=${fallbackInfo.reason} yt_code=${fallbackInfo.ytErrorCode ?? 'none'}`,
              disk_bounds: null,
            },
            locale
          )}
          onOpenDiagnostics={onOpenDiagnostics}
        />
      )}

      {saveError && (
        <Banner
          locale={locale}
          error={toErrorBannerModel(saveError, locale)}
          onOpenDiagnostics={onOpenDiagnostics}
        />
      )}

      {generateError && (
        <Banner
          locale={locale}
          error={toErrorBannerModel(generateError, locale)}
          onOpenDiagnostics={onOpenDiagnostics}
        />
      )}

      {/* Two columns: Player + dual range bars left, 300 px control panel right */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_300px] gap-6 items-start">
        <div className="min-w-0 space-y-4">
          {!isTimecodeOnlyActive ? (
            <div className="space-y-3">
              <BridgePlayer
                key={`${project.id}-${bridgeRetryNonce}`}
                locale={locale}
                ref={playerRef}
                bridgeUrl={previewConfig.bridge_url}
                protocolVersion={previewConfig.bridge_protocol_version}
                readyTimeoutMs={previewConfig.ready_timeout_ms}
                controlVideoId={previewConfig.control_video_id}
                videoId={project.source_video_id}
                probeDurationSeconds={project.duration_seconds}
                initialStartSeconds={initialStart}
                loopStartSeconds={validation.valid ? validation.startSeconds : null}
                loopEndSeconds={validation.valid ? validation.endSeconds : null}
                loopEnabled={loopEnabled}
                onStateChange={setPlayerState}
                onTimeChange={setCurrentTime}
                onAdStateChange={setIsAdPlaying}
                onReady={handleBridgeReady}
                onFallback={handleBridgeFallback}
              />

              {isAdPlaying && (
                <div
                  data-testid="ad-notice-banner"
                  role="status"
                  className="flex items-center gap-2 rounded-kw-md bg-kw-warning-weak border border-kw-warning/40 px-3 py-2 text-[12px] text-kw-warning"
                >
                  <Info size={14} strokeWidth={1.5} aria-hidden="true" />
                  <span>{t('range.adNotice', undefined, locale)}</span>
                </div>
              )}

              {/* Minimal external transport strip outside the 16:9 frame */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Button
                    variant="secondary"
                    size="28"
                    disabled={playerState === 'loading'}
                    leftIcon={
                      playerState === 'playing' ? (
                        <Pause size={13} strokeWidth={1.5} />
                      ) : (
                        <Play size={13} strokeWidth={1.5} />
                      )
                    }
                    onClick={handleTogglePlayPause}
                  >
                    {playerState === 'playing'
                      ? t('range.pause', undefined, locale)
                      : t('range.play', undefined, locale)}
                  </Button>
                  <Button
                    variant={loopEnabled ? 'primary' : 'secondary'}
                    size="28"
                    disabled={!validation.valid}
                    leftIcon={<Repeat size={13} strokeWidth={1.5} />}
                    onClick={handleToggleLoopRange}
                  >
                    {loopEnabled
                      ? t('range.stopLoop', undefined, locale)
                      : t('range.playRange', undefined, locale)}
                  </Button>
                </div>
                <span
                  data-testid="current-playback-time"
                  className="text-[12px] font-mono kw-tnum text-kw-text-muted"
                >
                  {formatTimecodeInput(currentTime)}
                </span>
              </div>
            </div>
          ) : (
            <Panel
              data-testid="timecode-only-panel"
              tone="surface"
              padding="lg"
              className="aspect-video flex flex-col items-start justify-center gap-3"
            >
              <div className="inline-flex items-center gap-2 text-kw-info text-[13px] font-medium">
                <Info size={16} strokeWidth={1.5} aria-hidden="true" />
                <span>{t('range.timecodeOnlyBanner', undefined, locale)}</span>
              </div>
              <p className="text-[13px] leading-5 text-kw-text-muted max-w-md">
                {isOwnerRestricted
                  ? t('range.timecodeOnlyOwnerHint', undefined, locale)
                  : fallbackInfo?.reason === 'ready_timeout'
                    ? t('range.timecodeOnlyTimeoutHint', undefined, locale)
                    : t('range.timecodeOnlyLoadErrorHint', undefined, locale)}
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {canRetryPreview && (
                  <Button
                    variant="primary"
                    size="32"
                    leftIcon={<RotateCcw size={14} strokeWidth={1.5} />}
                    onClick={handleRetryPreview}
                  >
                    {t('range.retryPreview', undefined, locale)}
                  </Button>
                )}
                <Button
                  variant="secondary"
                  size="32"
                  leftIcon={<ExternalLink size={14} strokeWidth={1.5} />}
                  onClick={() => void handleOpenInBrowser()}
                >
                  {t('range.openInBrowser', undefined, locale)}
                </Button>
              </div>
            </Panel>
          )}

          {/* Overview whole-video range bar */}
          <RangeBar
            testId="range-timeline-bar"
            ariaLabel={t('range.timelineOverviewAria', undefined, locale)}
            startAriaLabel={t('range.timelineStartAria', undefined, locale)}
            endAriaLabel={t('range.timelineEndAria', undefined, locale)}
            windowStart={0}
            windowEnd={videoDuration}
            videoDuration={videoDuration}
            rangeStart={startSeconds}
            rangeEnd={endSeconds}
            playhead={currentTime}
            showPlayhead={!isTimecodeOnlyActive}
            onChangeStart={applyStartSeconds}
            onChangeEnd={applyEndSeconds}
            onSeek={handleSeekOverview}
          />

          {/* Zoomed detail bar (auto-shown for multi-minute / multi-hour VODs) */}
          {showDetailBar && (
            <div data-testid="range-detail-section" className="space-y-2 pt-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[12px] font-medium text-kw-text-muted">
                    {t('range.timelineDetailLabel', undefined, locale)}
                  </span>
                  <SegmentedControl
                    ariaLabel={t('range.timelineDetailWindowAria', undefined, locale)}
                    value={String(detailWindowMinutes)}
                    onChange={(nextVal) => setDetailWindowMinutes(Number(nextVal))}
                    items={DETAIL_WINDOW_PRESETS_MIN.filter(
                      (m) => m * 60 <= Math.max(300, videoDuration)
                    ).map((m) => ({
                      id: String(m),
                      label: t('range.timelineWindowPreset', { minutes: m }, locale),
                    }))}
                  />
                </div>
                <Switch
                  checked={autoFollowDetail}
                  onCheckedChange={(checked) => {
                    setAutoFollowDetail(checked);
                    if (!checked) {
                      setFixedDetailCenter((startSeconds + endSeconds) / 2);
                    }
                  }}
                  label={t('range.timelineAutoFollow', undefined, locale)}
                />
              </div>

              <RangeBar
                testId="range-detail-bar"
                ariaLabel={t('range.timelineDetailLabel', undefined, locale)}
                startAriaLabel={t('range.detailStartAria', undefined, locale)}
                endAriaLabel={t('range.detailEndAria', undefined, locale)}
                windowStart={detailStart}
                windowEnd={detailEnd}
                videoDuration={videoDuration}
                rangeStart={startSeconds}
                rangeEnd={endSeconds}
                playhead={currentTime}
                showPlayhead={!isTimecodeOnlyActive}
                onChangeStart={applyStartSeconds}
                onChangeEnd={applyEndSeconds}
                onSeek={handleSeekOverview}
                heightClass="h-10"
              />
            </div>
          )}

          {/* Dev-only force timecode-only toggle */}
          {import.meta.env.DEV && previewConfig.can_force_timecode_only && (
            <div className="pt-1">
              <Switch
                checked={forceTimecodeOnly}
                onCheckedChange={handleToggleForceTimecodeOnly}
                label="Force timecode-only (DEV)"
              />
            </div>
          )}
        </div>

        {/* Right inspector panel (300 px) matching Pilih rentang@2x.png */}
        <aside className="flex flex-col gap-5">
          <Panel padding="md" className="space-y-4">
            <div className="space-y-2">
              <TimecodeInput
                id="range-start-input"
                data-testid="range-start-input"
                label={t('range.startLabel', undefined, locale)}
                valueSeconds={startSeconds}
                minSeconds={0}
                maxSeconds={videoDuration}
                onChangeSeconds={handleStartInputCommit}
                locale={locale}
              />
              <div className="flex items-center gap-1.5">
                <Button
                  variant="secondary"
                  size="28"
                  aria-label={t('range.nudgeStartAria', { delta: '-1' }, locale)}
                  onClick={() => nudgeStart(-1)}
                >
                  {t('range.nudgeMinus1', undefined, locale)}
                </Button>
                <Button
                  variant="secondary"
                  size="28"
                  aria-label={t('range.nudgeStartAria', { delta: '+1' }, locale)}
                  onClick={() => nudgeStart(1)}
                >
                  {t('range.nudgePlus1', undefined, locale)}
                </Button>
                <Button
                  variant="secondary"
                  size="28"
                  data-testid="range-set-start-btn"
                  disabled={!playerControlsReady}
                  onClick={handleSetStartHere}
                  className="ml-auto"
                >
                  {t('range.setHereShort', undefined, locale)}
                </Button>
              </div>
            </div>

            <div className="space-y-2">
              <TimecodeInput
                id="range-end-input"
                data-testid="range-end-input"
                label={t('range.endLabel', undefined, locale)}
                valueSeconds={endSeconds}
                minSeconds={0}
                maxSeconds={videoDuration}
                onChangeSeconds={handleEndInputCommit}
                locale={locale}
              />
              <div className="flex items-center gap-1.5">
                <Button
                  variant="secondary"
                  size="28"
                  aria-label={t('range.nudgeEndAria', { delta: '-1' }, locale)}
                  onClick={() => nudgeEnd(-1)}
                >
                  {t('range.nudgeMinus1', undefined, locale)}
                </Button>
                <Button
                  variant="secondary"
                  size="28"
                  aria-label={t('range.nudgeEndAria', { delta: '+1' }, locale)}
                  onClick={() => nudgeEnd(1)}
                >
                  {t('range.nudgePlus1', undefined, locale)}
                </Button>
                <Button
                  variant="secondary"
                  size="28"
                  data-testid="range-set-end-btn"
                  disabled={!playerControlsReady}
                  onClick={handleSetEndHere}
                  className="ml-auto"
                >
                  {t('range.setHereShort', undefined, locale)}
                </Button>
              </div>
            </div>

            <div className="border-t border-kw-border-subtle pt-3 space-y-2 text-[12px] leading-5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-kw-text-muted">
                  {t('range.clipDurationLabel', undefined, locale)}
                </span>
                <span
                  data-testid="range-duration-value"
                  className="font-mono kw-tnum text-kw-text font-medium"
                >
                  {validation.valid
                    ? formatCompactMmSs(validation.durationSeconds)
                    : formatCompactMmSs(Math.max(0, endSeconds - startSeconds))}
                </span>
              </div>
              <div className="flex items-start justify-between gap-2">
                <span className="text-kw-text-muted shrink-0">
                  {t('range.downloadEstimateLabel', undefined, locale)}
                </span>
                <div
                  data-testid="download-estimate-text"
                  className="font-mono kw-tnum text-right flex flex-col items-end leading-4 gap-0.5"
                >
                  {validation.valid ? (
                    <>
                      <span className="text-kw-text whitespace-nowrap">{estimateParts.point}</span>
                      <span className="text-[11px] text-kw-text-muted whitespace-nowrap">
                        {estimateParts.range}
                      </span>
                    </>
                  ) : (
                    <span className="text-kw-text-muted">—</span>
                  )}
                </div>
              </div>
            </div>

            {!validation.valid && (
              <div
                data-testid="range-validation-error"
                role="status"
                className={
                  isMaxRangeExceeded
                    ? 'rounded-kw-md bg-kw-warning-weak border border-kw-warning/40 px-3 py-2 text-[12px] leading-4 text-kw-warning'
                    : 'rounded-kw-md bg-kw-danger-weak border border-kw-danger/40 px-3 py-2 text-[12px] leading-4 text-kw-danger'
                }
              >
                {isMaxRangeExceeded
                  ? t(
                      'range.maxRangeDisabledHint',
                      {
                        maxSeconds: previewConfig.max_range_seconds,
                        maxMinutes: Math.round(previewConfig.max_range_seconds / 60),
                      },
                      locale
                    )
                  : t(
                      validation.reasonKey,
                      {
                        duration: formatDurationHms(videoDuration),
                        maxSeconds: previewConfig.max_range_seconds,
                        maxMinutes: Math.round(previewConfig.max_range_seconds / 60),
                      },
                      locale
                    )}
              </div>
            )}

            <Button variant="secondary" size="28" onClick={onBackHome} className="w-full">
              {t('range.backHome', undefined, locale)}
            </Button>
          </Panel>

          <Button
            variant="primary"
            size="40"
            data-testid="next-download-button"
            loading={startingDownload}
            disabled={!validation.valid || startingDownload}
            onClick={() => void handleStartDownloadPipeline()}
            className="w-full"
          >
            {startingDownload
              ? t('range.generating', undefined, locale)
              : t('range.nextDownload', undefined, locale)}
          </Button>
        </aside>
      </div>
    </section>
  );
}
