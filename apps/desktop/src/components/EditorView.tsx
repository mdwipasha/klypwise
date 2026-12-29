import { SupportedLocale, t } from '@klypwise/i18n';
import {
  clampSafeOffsetYPct,
  Composition,
  CompositionSchema,
  effectiveCaptionAnimation,
  groupCaptionWordsIntoCues,
  Rect,
  SourceTranscriptSchema,
} from '@klypwise/shared';
import { convertFileSrc } from '@tauri-apps/api/core';
import {
  AudioLines,
  Captions,
  Frame,
  LayoutTemplate,
  PanelRight,
  Pause,
  Play,
  Redo2,
  Repeat,
  SkipBack,
  SkipForward,
  Undo2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  MouseEvent as ReactMouseEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  WheelEvent as ReactWheelEvent,
} from 'react';
import { RegisteredCommand, useRegisterCommands } from '../commands';
import {
  cropRectToCssTransform,
  evaluateCropSourceQuality,
  getZoomFromCropRect,
  MAX_CROP_ZOOM,
  MIN_CROP_ZOOM,
} from '../editor/cropMath';
import {
  createEditorState,
  EditorAction,
  EditorState,
  executeEditorCommand,
  getFillCrop,
  getTrimBounds,
  markEditorSaved,
  redoEditorCommand,
  syncTranscriptAndCaptionsFromBackend,
  undoEditorCommand,
} from '../editor/editorState';
import {
  DEFAULT_MIN_CLIP_MS,
  frameDurationMs,
  snapMsToFrame,
  stepByFramesTarget,
} from '../editor/frameMath';
import {
  AppCommandError,
  CaptionsEtaPreview,
  commands,
  events,
  JobEventPayload,
  JobRecord,
  PreviewCaptionsClipOutcome,
  ProjectMediaInfo,
  ProjectRecord,
  ThumbnailProgressEvent,
} from '../ipc/bindings';
import {
  Banner,
  Button,
  Chip,
  Dialog,
  IconButton,
  Logo,
  Panel,
  Skeleton,
  toErrorBannerModel,
} from '../ui';
import { formatFrameTimecodeMs } from '../editor/frameMath';
import { EditorCaptionPanel } from './EditorCaptionPanel';
import { EditorTimeline, FilmstripStatus } from './EditorTimeline';
import { estimateExportOutputSizeBytes, ExportPanel, ExportPanelMode } from './ExportPanel';

export interface EditorViewProps {
  locale: SupportedLocale;
  project: ProjectRecord;
  workspaceRoot: string | null;
  onBackHome: () => void;
  onChangeRange: (updated?: ProjectRecord) => void;
  onOpenDiagnostics: () => void;
  onOpenClips?: () => void;
  onProjectUpdated: (project: ProjectRecord) => void;
  onStartGenerate?: (projectId: string) => Promise<JobRecord | null>;
}

const TIMELINE_HEIGHT_STORAGE_KEY = 'klypwise.editor.timelineHeightPx';

function readTimelineHeightPx(): number {
  try {
    const raw = Number(window.localStorage.getItem(TIMELINE_HEIGHT_STORAGE_KEY));
    if (Number.isFinite(raw) && raw >= 120 && raw <= 280) return Math.round(raw);
  } catch {
    // Ignore storage unavailability
  }
  return 150;
}

type SaveStatus = 'saved' | 'dirty' | 'saving' | 'error';

const ALLOWED_REL_PREFIX = /^(cache|projects)\//;

export function buildWorkspaceAssetUrl(
  workspaceRoot: string | null,
  relPath: string | null
): string | null {
  if (!relPath || !ALLOWED_REL_PREFIX.test(relPath) || relPath.includes('..')) {
    return null;
  }
  if (!workspaceRoot) {
    return convertFileSrc(relPath);
  }
  const cleanRoot = workspaceRoot.replace(/[\\/]+$/, '');
  const sep = cleanRoot.includes('\\') && !cleanRoot.includes('/') ? '\\' : '/';
  const joined = `${cleanRoot}${sep}${relPath.split('/').join(sep)}`;
  return convertFileSrc(joined);
}

type VideoFrameCb = (now: number, meta: { mediaTime?: number }) => void;

type VideoWithFrameCallback = HTMLVideoElement & {
  requestVideoFrameCallback?: (cb: VideoFrameCb) => number;
  cancelVideoFrameCallback?: (handle: number) => void;
};

export function EditorView({
  locale,
  project,
  workspaceRoot,
  onBackHome,
  onChangeRange,
  onOpenDiagnostics,
  onOpenClips,
  onProjectUpdated,
  onStartGenerate,
}: EditorViewProps) {
  const [media, setMedia] = useState<ProjectMediaInfo | null>(null);
  const [loadError, setLoadError] = useState<AppCommandError | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [editorState, setEditorState] = useState<EditorState | null>(null);

  const [saveStatus, setSaveStatus] = useState<SaveStatus>('saved');
  const [saveError, setSaveError] = useState<AppCommandError | null>(null);
  const [decodeError, setDecodeError] = useState<boolean>(false);
  const [reproxyLoading, setReproxyLoading] = useState<boolean>(false);

  const [pendingNav, setPendingNav] = useState<'home' | 'range' | null>(null);

  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [loopSelection, setLoopSelection] = useState<boolean>(true);
  const [muted, setMuted] = useState<boolean>(false);
  const [playbackRate, setPlaybackRate] = useState<0.5 | 1 | 2>(1);
  const [playheadMs, setPlayheadMs] = useState<number>(0);

  const [filmstripFrames, setFilmstripFrames] = useState<string[]>([]);
  const [filmstripStatus, setFilmstripStatus] = useState<FilmstripStatus>('idle');
  const [filmstripProgress, setFilmstripProgress] = useState<ThumbnailProgressEvent | null>(null);

  // Export state
  const [exportMode, setExportMode] = useState<ExportPanelMode | null>(null);
  const [exportJob, setExportJob] = useState<JobRecord | null>(null);
  const [exportLiveEvent, setExportLiveEvent] = useState<JobEventPayload | null>(null);
  const [exportOutputDir, setExportOutputDir] = useState<string>('');
  const [exportEncoderLabel, setExportEncoderLabel] = useState<string>('');
  const [exportBusyError, setExportBusyError] = useState<AppCommandError | null>(null);
  const [exportHistory, setExportHistory] = useState<JobRecord[]>([]);

  // Right-side panel tab + Captions state (M1.6)
  const [activeTab, setActiveTab] = useState<'frame' | 'captions'>('frame');
  const [timelineZoom, setTimelineZoom] = useState<number>(1);
  const [timelineHeightPx, setTimelineHeightPx] = useState<number>(readTimelineHeightPx);
  const [inspectorDrawerOpen, setInspectorDrawerOpen] = useState<boolean>(false);
  const [isDesktopInspector, setIsDesktopInspector] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true;
    const mq = window.matchMedia('(min-width: 1100px)');
    return mq.matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(min-width: 1100px)');
    setIsDesktopInspector(mq.matches);
    const onChange = (ev: MediaQueryListEvent) => setIsDesktopInspector(ev.matches);
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    }
    return undefined;
  }, []);
  const [captionsEtaPreview, setCaptionsEtaPreview] = useState<CaptionsEtaPreview | null>(null);
  const [captionJob, setCaptionJob] = useState<JobRecord | null>(null);
  const [captionLiveEvent, setCaptionLiveEvent] = useState<JobEventPayload | null>(null);
  const [captionBusyError, setCaptionBusyError] = useState<AppCommandError | null>(null);
  const [accuratePreviewLoading, setAccuratePreviewLoading] = useState<boolean>(false);
  const [accuratePreviewOutcome, setAccuratePreviewOutcome] =
    useState<PreviewCaptionsClipOutcome | null>(null);
  const [accuratePreviewError, setAccuratePreviewError] = useState<AppCommandError | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const overviewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const overviewContainerRef = useRef<HTMLDivElement | null>(null);
  const previewContainerRef = useRef<HTMLDivElement | null>(null);
  const lastOverviewDrawRef = useRef<number>(0);
  const editorStateRef = useRef<EditorState | null>(null);
  const savingInFlightRef = useRef<boolean>(false);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const loopSelectionRef = useRef<boolean>(true);
  const mediaTimeSecRef = useRef<number>(0);
  const stepVerifyCancelRef = useRef<(() => void) | null>(null);
  const isExportActiveRef = useRef<boolean>(false);
  const showExportConfirmRef = useRef<() => void>(() => undefined);
  const startCaptionsRef = useRef<() => Promise<void>>(async () => undefined);

  const isExportActive = exportMode === 'running';
  isExportActiveRef.current = isExportActive;
  editorStateRef.current = editorState;
  loopSelectionRef.current = loopSelection;

  // Load media metadata & initial/saved composition
  const loadMedia = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    setDecodeError(false);
    const res = await commands.getProjectMedia(project.id);
    if (res.status === 'error') {
      setLoadError(res.error);
      setLoading(false);
      return;
    }
    const info = res.data;
    setMedia(info);
    try {
      const parsedJson = JSON.parse(info.composition_json) as unknown;
      const parsedComp = CompositionSchema.safeParse(parsedJson);
      if (!parsedComp.success) {
        setLoadError({
          code: 'E_TEMPLATE_INVALID',
          message_key: 'err.E_TEMPLATE_INVALID.body',
          message: 'Saved composition failed validation',
          detail: parsedComp.error.issues.map((issue) => issue.message).join('; '),
          disk_bounds: null,
        });
        setLoading(false);
        return;
      }
      let loadedTranscript = null;
      if (typeof commands.getProjectTranscript === 'function') {
        try {
          const trRes = await commands.getProjectTranscript(project.id);
          if (trRes.status === 'ok' && trRes.data) {
            const parsedTr = SourceTranscriptSchema.safeParse(trRes.data);
            if (parsedTr.success) loadedTranscript = parsedTr.data;
          }
        } catch {
          loadedTranscript = null;
        }
      }
      const initial = createEditorState(
        parsedComp.data,
        {
          fps: { num: info.fps_num, den: info.fps_den },
          sourceWidth: info.width,
          sourceHeight: info.height,
          sourceDurationMs: info.duration_ms,
          minClipMs: DEFAULT_MIN_CLIP_MS,
          maxClipMs: Math.max(1000, info.max_clip_seconds * 1000),
        },
        loadedTranscript
      );
      setEditorState(initial);
      const trim = getTrimBounds(initial.composition);
      mediaTimeSecRef.current = trim.inMs / 1000;
      setPlayheadMs(trim.inMs);
      setSaveStatus('saved');
      setSaveError(null);
    } catch (err: unknown) {
      setLoadError({
        code: 'E_TEMPLATE_INVALID',
        message_key: 'err.E_TEMPLATE_INVALID.body',
        message: 'Failed to parse composition JSON',
        detail: err instanceof Error ? err.message : String(err),
        disk_bounds: null,
      });
    } finally {
      setLoading(false);
    }
  }, [project.id]);

  useEffect(() => {
    void loadMedia();
  }, [loadMedia]);

  // Listen for thumbnail progress events + start filmstrip job when playable
  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | null = null;
    if (typeof events?.thumbnailProgressEvent?.listen === 'function') {
      events.thumbnailProgressEvent
        .listen((ev) => {
          if (disposed || ev.payload.project_id !== project.id) return;
          setFilmstripProgress(ev.payload);
        })
        .then((fn) => {
          if (disposed) fn();
          else unlisten = fn;
        })
        .catch(() => undefined);
    }
    return () => {
      disposed = true;
      if (unlisten) unlisten();
    };
  }, [project.id]);

  // Listen for export & captions job events
  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | null = null;
    if (typeof events?.jobEventPayload?.listen === 'function') {
      events.jobEventPayload
        .listen((ev) => {
          if (disposed || ev.payload.projectId !== project.id) return;
          if (ev.payload.kind === 'captions') {
            setCaptionLiveEvent(ev.payload);
            const cState = ev.payload.state;
            setCaptionJob((prev) =>
              prev && prev.id === ev.payload.jobId
                ? {
                    ...prev,
                    status: cState,
                    stage: ev.payload.stage.id,
                    error_code: ev.payload.error?.code ?? prev.error_code,
                  }
                : prev
            );
            if (cState === 'succeeded') {
              void Promise.all([
                commands.getProjectMedia(project.id),
                typeof commands.getProjectTranscript === 'function'
                  ? commands.getProjectTranscript(project.id)
                  : Promise.resolve({ status: 'ok' as const, data: null }),
              ])
                .then(([mediaRes, trRes]) => {
                  if (disposed || mediaRes.status !== 'ok') return;
                  const parsedComp = CompositionSchema.safeParse(
                    JSON.parse(mediaRes.data.composition_json) as unknown
                  );
                  if (!parsedComp.success) return;
                  const parsedTr =
                    trRes.status === 'ok' && trRes.data
                      ? SourceTranscriptSchema.safeParse(trRes.data)
                      : null;
                  setEditorState((prev) =>
                    prev
                      ? syncTranscriptAndCaptionsFromBackend(
                          prev,
                          parsedComp.data,
                          parsedTr && parsedTr.success ? parsedTr.data : prev.transcript
                        )
                      : prev
                  );
                })
                .catch(() => undefined);
            }
            return;
          }
          if (ev.payload.kind !== 'export') return;
          setExportLiveEvent(ev.payload);
          const state = ev.payload.state;
          if (state === 'running' || state === 'queued') {
            setExportMode('running');
          } else if (state === 'succeeded') {
            setExportMode('succeeded');
            // Refresh history after success
            void Promise.resolve(commands.listExportJobs?.(project.id))
              .then((res) => {
                if (!disposed && res && res.status === 'ok') setExportHistory(res.data);
              })
              .catch(() => undefined);
          } else if (state === 'failed') {
            setExportMode('failed');
            void Promise.resolve(commands.listExportJobs?.(project.id))
              .then((res) => {
                if (!disposed && res && res.status === 'ok') setExportHistory(res.data);
              })
              .catch(() => undefined);
          } else if (state === 'cancelled') {
            setExportMode('cancelled');
          } else if (state === 'interrupted') {
            setExportMode('interrupted');
          }
        })
        .then((fn) => {
          if (disposed) fn();
          else unlisten = fn;
        })
        .catch(() => undefined);
    }
    return () => {
      disposed = true;
      if (unlisten) unlisten();
    };
  }, [project.id]);

  // Load export history, default output dir, and encoder summary on mount
  useEffect(() => {
    let disposed = false;
    void Promise.resolve(commands.listExportJobs?.(project.id))
      .then((res) => {
        if (disposed || !res || res.status !== 'ok') return;
        setExportHistory(res.data);
        const latest = res.data[0];
        if (
          latest &&
          (latest.status === 'running' ||
            latest.status === 'queued' ||
            latest.status === 'interrupted')
        ) {
          setExportJob(latest);
          setExportMode(latest.status === 'interrupted' ? 'interrupted' : 'running');
        }
      })
      .catch(() => undefined);
    void Promise.resolve(commands.getExportOutputDir?.())
      .then((res) => {
        if (!disposed && res && res.status === 'ok') setExportOutputDir(res.data);
      })
      .catch(() => undefined);
    void Promise.resolve(commands.getSettingsOverview?.())
      .then((res) => {
        if (!disposed && res && res.status === 'ok') {
          const enc = res.data.encoder_status;
          if (enc.cached_encoder && enc.fingerprint_matches) {
            setExportEncoderLabel(enc.cached_encoder);
          } else if (enc.chain_order.length > 0) {
            setExportEncoderLabel(
              t('editor.export.confirmEncoderAuto', { chain: enc.chain_order.join(' → ') }, locale)
            );
          }
        }
      })
      .catch(() => undefined);
    return () => {
      disposed = true;
    };
  }, [locale, project.id]);

  const startFilmstrip = useCallback(async () => {
    setFilmstripStatus('generating');
    setFilmstripProgress(null);
    const res = await commands.generateProjectThumbnails(project.id);
    if (res.status === 'ok') {
      const urls = res.data.frame_rel_paths
        .map((rel) => buildWorkspaceAssetUrl(workspaceRoot, rel))
        .filter((u): u is string => u !== null);
      setFilmstripFrames(urls);
      setFilmstripStatus('ready');
    } else if (res.error.code === 'E_JOB_CANCELLED') {
      setFilmstripStatus('cancelled');
    } else {
      setFilmstripStatus('error');
    }
  }, [project.id, workspaceRoot]);

  useEffect(() => {
    if (!media || media.media_missing || media.proxy_missing || !media.playable_rel_path) {
      return undefined;
    }
    void startFilmstrip();
    return () => {
      void Promise.resolve(commands.cancelProjectThumbnails(project.id)).catch(() => undefined);
    };
  }, [media, project.id, startFilmstrip]);

  // Autosave logic (debounced ~1s + blur + unmount flush)
  const flushSave = useCallback(async (): Promise<boolean> => {
    const current = editorStateRef.current;
    if (!current || !current.dirty || savingInFlightRef.current) {
      return current ? !current.dirty : true;
    }
    savingInFlightRef.current = true;
    setSaveStatus('saving');
    setSaveError(null);
    const payload = JSON.stringify(current.composition);
    try {
      const res = await commands.saveComposition(project.id, payload);
      if (res.status === 'ok') {
        let parsedPersisted: Composition | undefined;
        try {
          const parsed = CompositionSchema.safeParse(JSON.parse(res.data.composition_json));
          if (parsed.success) parsedPersisted = parsed.data;
        } catch {
          parsedPersisted = undefined;
        }
        setEditorState((prev) => {
          if (!prev) return prev;
          // Keep dirty=true if another edit happened while awaiting IPC
          if (JSON.stringify(prev.composition) !== payload) {
            return prev;
          }
          return markEditorSaved(prev, parsedPersisted);
        });
        setSaveStatus('saved');
        onProjectUpdated(res.data.project);
        return true;
      }
      setSaveStatus('error');
      setSaveError(res.error);
      return false;
    } catch (err: unknown) {
      setSaveStatus('error');
      setSaveError({
        code: 'E_UNKNOWN',
        message_key: 'err.E_UNKNOWN.body',
        message: err instanceof Error ? err.message : String(err),
        detail: err instanceof Error ? err.message : String(err),
        disk_bounds: null,
      });
      return false;
    } finally {
      savingInFlightRef.current = false;
    }
  }, [onProjectUpdated, project.id]);

  useEffect(() => {
    if (!editorState?.dirty) return undefined;
    setSaveStatus((prev) => (prev === 'saving' ? prev : 'dirty'));
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      void flushSave();
    }, 1000);
    return () => {
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
    };
  }, [editorState?.composition, editorState?.dirty, flushSave]);

  useEffect(() => {
    const onBlur = () => {
      if (editorStateRef.current?.dirty) {
        void flushSave();
      }
    };
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('blur', onBlur);
      if (editorStateRef.current?.dirty) {
        void Promise.resolve(
          commands.saveComposition(project.id, JSON.stringify(editorStateRef.current.composition))
        ).catch(() => undefined);
      }
    };
  }, [flushSave, project.id]);

  const dispatchCommand = useCallback((action: EditorAction) => {
    if (isExportActiveRef.current) return;
    setEditorState((prev) => (prev ? executeEditorCommand(prev, action) : prev));
  }, []);

  const handleUndo = useCallback(() => {
    if (isExportActiveRef.current) return;
    setEditorState((prev) => (prev ? undoEditorCommand(prev) : prev));
  }, []);

  const handleRedo = useCallback(() => {
    if (isExportActiveRef.current) return;
    setEditorState((prev) => (prev ? redoEditorCommand(prev) : prev));
  }, []);

  const currentTrim = useMemo(
    () => (editorState ? getTrimBounds(editorState.composition) : { inMs: 0, outMs: 1000 }),
    [editorState]
  );

  const currentCrop: Rect = useMemo(() => {
    if (!editorState || !media) {
      return { x: 0.34, y: 0, w: 0.32, h: 1 };
    }
    return getFillCrop(editorState.composition, media.width, media.height);
  }, [editorState, media]);

  const cropZoom = useMemo(() => {
    if (!media) return 1;
    return getZoomFromCropRect(currentCrop, media.width, media.height);
  }, [currentCrop, media]);

  const handleTimelineHeightChange = useCallback((nextH: number) => {
    const clamped = Math.max(120, Math.min(280, Math.round(nextH)));
    setTimelineHeightPx(clamped);
    try {
      window.localStorage.setItem(TIMELINE_HEIGHT_STORAGE_KEY, String(clamped));
    } catch {
      // Ignore storage unavailability
    }
  }, []);

  // Throttled ~5 fps overview canvas redraw
  const drawOverviewFrame = useCallback(
    (force = false) => {
      const canvas = overviewCanvasRef.current;
      const video = videoRef.current;
      if (!canvas || !video) return;
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      if (!force && now - lastOverviewDrawRef.current < 200) {
        return;
      }
      lastOverviewDrawRef.current = now;
      try {
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        const cw = canvas.width;
        const ch = canvas.height;
        const styles =
          typeof window !== 'undefined' ? window.getComputedStyle(document.documentElement) : null;
        const bgColor = styles?.getPropertyValue('--kw-bg').trim() || '#0d0e11';
        const accentColor = styles?.getPropertyValue('--kw-accent').trim() || '#a6e56d';
        ctx.clearRect(0, 0, cw, ch);
        if (video.readyState >= 2) {
          ctx.drawImage(video, 0, 0, cw, ch);
        } else {
          ctx.fillStyle = bgColor;
          ctx.fillRect(0, 0, cw, ch);
        }
        // Subtle vignette outside crop box
        ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
        ctx.fillRect(0, 0, cw, ch);
        const rx = currentCrop.x * cw;
        const ry = currentCrop.y * ch;
        const rw = currentCrop.w * cw;
        const rh = currentCrop.h * ch;
        if (video.readyState >= 2) {
          ctx.save();
          ctx.beginPath();
          ctx.rect(rx, ry, rw, rh);
          ctx.clip();
          ctx.drawImage(video, 0, 0, cw, ch);
          ctx.restore();
        }
        ctx.strokeStyle = accentColor;
        ctx.lineWidth = 2;
        ctx.strokeRect(rx, ry, rw, rh);
      } catch {
        // Ignore JSDOM / headless canvas errors cleanly
      }
    },
    [currentCrop]
  );

  useEffect(() => {
    drawOverviewFrame(true);
  }, [drawOverviewFrame]);

  // Cancel any pending rVFC seek-and-verify operation
  const cancelPendingStepVerify = useCallback(() => {
    if (stepVerifyCancelRef.current) {
      stepVerifyCancelRef.current();
      stepVerifyCancelRef.current = null;
    }
  }, []);

  // Seek helper (used for timeline clicks, Home/End, +/-1s jumps)
  const seekToMs = useCallback(
    (rawMs: number) => {
      if (!editorState) return;
      cancelPendingStepVerify();
      const snapped = snapMsToFrame(
        rawMs,
        editorState.bounds.fps,
        editorState.bounds.sourceDurationMs
      );
      const sec = snapped / 1000;
      mediaTimeSecRef.current = sec;
      setPlayheadMs(snapped);
      const vid = videoRef.current as VideoWithFrameCallback | null;
      if (vid) {
        if (typeof vid.requestVideoFrameCallback === 'function') {
          let cancelled = false;
          const handle = vid.requestVideoFrameCallback((_now, metadata) => {
            if (cancelled) return;
            stepVerifyCancelRef.current = null;
            if (typeof metadata?.mediaTime === 'number' && Number.isFinite(metadata.mediaTime)) {
              mediaTimeSecRef.current = metadata.mediaTime;
              setPlayheadMs(
                Math.min(editorState.bounds.sourceDurationMs, Math.round(metadata.mediaTime * 1000))
              );
              drawOverviewFrame(true);
            }
          });
          stepVerifyCancelRef.current = () => {
            cancelled = true;
            vid.cancelVideoFrameCallback?.(handle);
          };
        }
        vid.currentTime = sec;
      }
      drawOverviewFrame(true);
    },
    [cancelPendingStepVerify, drawOverviewFrame, editorState]
  );

  // Frame-accurate step with WebView2 rVFC metadata.mediaTime seek-and-verify
  const stepFrames = useCallback(
    (deltaFrames: number) => {
      const st = editorStateRef.current;
      if (!st || deltaFrames === 0) return;
      cancelPendingStepVerify();

      const prevSec = mediaTimeSecRef.current;
      const { targetIndex, targetSec, targetMs } = stepByFramesTarget(
        prevSec,
        deltaFrames,
        st.bounds.fps,
        st.bounds.sourceDurationMs
      );
      const frameDurSec = frameDurationMs(st.bounds.fps) / 1000;
      const durSec = st.bounds.sourceDurationMs / 1000;

      // Optimistic readout update (later refined by rVFC metadata.mediaTime if available)
      mediaTimeSecRef.current = targetMs / 1000;
      setPlayheadMs(targetMs);

      const vid = videoRef.current as VideoWithFrameCallback | null;
      if (!vid) {
        drawOverviewFrame(true);
        return;
      }

      if (typeof vid.requestVideoFrameCallback !== 'function') {
        vid.currentTime = targetSec;
        drawOverviewFrame(true);
        return;
      }

      let cancelled = false;
      let currentHandle: number | null = null;
      let currentTargetSec = targetSec;
      let attempts = 0;

      const armVerify = () => {
        if (cancelled) return;
        attempts += 1;
        currentHandle = vid.requestVideoFrameCallback((_now, metadata) => {
          if (cancelled) return;
          const mt =
            typeof metadata?.mediaTime === 'number' && Number.isFinite(metadata.mediaTime)
              ? metadata.mediaTime
              : vid.currentTime;

          const stuckForward =
            deltaFrames > 0 &&
            currentTargetSec < durSec - frameDurSec * 0.1 &&
            mt <= prevSec + frameDurSec * 0.25;
          const stuckBackward =
            deltaFrames < 0 && targetIndex > 0 && mt >= prevSec - frameDurSec * 0.25;

          if ((stuckForward || stuckBackward) && attempts < 3) {
            currentTargetSec = Math.max(
              0,
              Math.min(durSec, currentTargetSec + (deltaFrames > 0 ? 0.5 : -0.5) * frameDurSec)
            );
            armVerify();
            vid.currentTime = currentTargetSec;
            return;
          }

          stepVerifyCancelRef.current = null;
          mediaTimeSecRef.current = mt;
          setPlayheadMs(Math.min(st.bounds.sourceDurationMs, Math.round(mt * 1000)));
          drawOverviewFrame(true);
        });
      };

      stepVerifyCancelRef.current = () => {
        cancelled = true;
        if (currentHandle !== null) {
          vid.cancelVideoFrameCallback?.(currentHandle);
        }
      };

      armVerify();
      vid.currentTime = currentTargetSec;
    },
    [cancelPendingStepVerify, drawOverviewFrame]
  );

  const togglePlayPause = useCallback(async () => {
    const vid = videoRef.current;
    if (!vid) return;
    if (!vid.paused) {
      vid.pause();
      setIsPlaying(false);
      return;
    }
    if (
      loopSelectionRef.current &&
      (playheadMs < currentTrim.inMs || playheadMs >= currentTrim.outMs)
    ) {
      vid.currentTime = currentTrim.inMs / 1000;
      setPlayheadMs(currentTrim.inMs);
    }
    try {
      await vid.play();
      setIsPlaying(true);
    } catch {
      setIsPlaying(false);
    }
  }, [currentTrim.inMs, currentTrim.outMs, playheadMs]);

  // Frame-accurate time synchronization (requestVideoFrameCallback + rAF fallback)
  useEffect(() => {
    const vid = videoRef.current as VideoWithFrameCallback | null;
    if (!vid || !media) return undefined;

    let stopped = false;
    let vfcHandle: number | null = null;
    let rafHandle: number | null = null;

    const handleFrameTime = (seconds: number) => {
      mediaTimeSecRef.current = seconds;
      const rawMs = Math.round(seconds * 1000);
      if (loopSelectionRef.current && !vid.paused && rawMs >= currentTrim.outMs) {
        const loopSec = currentTrim.inMs / 1000;
        mediaTimeSecRef.current = loopSec;
        vid.currentTime = loopSec;
        setPlayheadMs(currentTrim.inMs);
      } else {
        setPlayheadMs(rawMs);
      }
      drawOverviewFrame(false);
    };

    const scheduleVfc = () => {
      if (stopped || typeof vid.requestVideoFrameCallback !== 'function') return;
      vfcHandle = vid.requestVideoFrameCallback((_now, metadata) => {
        if (stopped) return;
        const sec =
          typeof metadata?.mediaTime === 'number' && Number.isFinite(metadata.mediaTime)
            ? metadata.mediaTime
            : vid.currentTime;
        handleFrameTime(sec);
        if (!vid.paused) {
          scheduleVfc();
        }
      });
    };

    const onPlay = () => {
      cancelPendingStepVerify();
      setIsPlaying(true);
      if (typeof vid.requestVideoFrameCallback === 'function') {
        scheduleVfc();
      } else {
        const tick = () => {
          if (stopped || vid.paused) return;
          handleFrameTime(vid.currentTime);
          rafHandle = window.requestAnimationFrame(tick);
        };
        rafHandle = window.requestAnimationFrame(tick);
      }
    };

    const onPause = () => {
      setIsPlaying(false);
      drawOverviewFrame(true);
    };

    const onTimeUpdate = () => {
      if (vid.paused && typeof vid.requestVideoFrameCallback === 'function') {
        return;
      }
      handleFrameTime(vid.currentTime);
    };

    const onSeeked = () => {
      if (typeof vid.requestVideoFrameCallback !== 'function') {
        mediaTimeSecRef.current = vid.currentTime;
        setPlayheadMs(Math.round(vid.currentTime * 1000));
      }
      drawOverviewFrame(true);
    };

    const onLoadedData = () => {
      if (vid.currentTime === 0 && currentTrim.inMs > 0) {
        mediaTimeSecRef.current = currentTrim.inMs / 1000;
        vid.currentTime = currentTrim.inMs / 1000;
      }
      drawOverviewFrame(true);
    };

    vid.addEventListener('play', onPlay);
    vid.addEventListener('pause', onPause);
    vid.addEventListener('timeupdate', onTimeUpdate);
    vid.addEventListener('seeked', onSeeked);
    vid.addEventListener('loadeddata', onLoadedData);
    return () => {
      stopped = true;
      cancelPendingStepVerify();
      vid.removeEventListener('play', onPlay);
      vid.removeEventListener('pause', onPause);
      vid.removeEventListener('timeupdate', onTimeUpdate);
      vid.removeEventListener('seeked', onSeeked);
      vid.removeEventListener('loadeddata', onLoadedData);
      if (vfcHandle !== null && typeof vid.cancelVideoFrameCallback === 'function') {
        vid.cancelVideoFrameCallback(vfcHandle);
      }
      if (rafHandle !== null) {
        window.cancelAnimationFrame(rafHandle);
      }
    };
  }, [currentTrim.inMs, currentTrim.outMs, drawOverviewFrame, media]);

  // Sync mute and playback rate to `<video>`
  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;
    vid.muted = muted;
    vid.playbackRate = playbackRate;
  }, [muted, playbackRate, media]);

  // Keyboard shortcuts registered via the central command registry
  const editorCommands = useMemo<RegisteredCommand[]>(
    () => [
      {
        id: 'editor.undo',
        title: t('palette.shortcutUndo', undefined, locale),
        group: 'editor',
        scope: 'editor',
        keywords: ['undo', 'urungkan'],
        shortcuts: [{ combo: 'Mod+Z', display: 'Ctrl+Z' }],
        run: () => {
          handleUndo();
        },
      },
      {
        id: 'editor.redo',
        title: t('palette.shortcutRedo', undefined, locale),
        group: 'editor',
        scope: 'editor',
        keywords: ['redo', 'ulangi'],
        shortcuts: [
          { combo: 'Mod+Shift+Z', display: 'Ctrl+Shift+Z' },
          { combo: 'Mod+Y', display: 'Ctrl+Y' },
        ],
        run: () => {
          handleRedo();
        },
      },
      {
        id: 'editor.playPause',
        title: t('palette.shortcutPlayPause', undefined, locale),
        group: 'editor',
        scope: 'editor',
        keywords: ['play', 'pause', 'putar', 'jeda', 'space'],
        shortcuts: [{ combo: 'Space', display: 'Space' }],
        run: () => {
          if (!editorStateRef.current) return;
          void togglePlayPause();
        },
      },
      {
        id: 'editor.stepBack',
        title: t('palette.shortcutStepBack', undefined, locale),
        group: 'editor',
        scope: 'editor',
        keywords: ['frame', 'mundur'],
        shortcuts: [{ combo: 'ArrowLeft' }],
        run: () => {
          if (!editorStateRef.current) return;
          stepFrames(-1);
        },
      },
      {
        id: 'editor.stepForward',
        title: t('palette.shortcutStepForward', undefined, locale),
        group: 'editor',
        scope: 'editor',
        keywords: ['frame', 'maju'],
        shortcuts: [{ combo: 'ArrowRight' }],
        run: () => {
          if (!editorStateRef.current) return;
          stepFrames(1);
        },
      },
      {
        id: 'editor.seekBack1s',
        title: t('palette.shortcutSeekBack1s', undefined, locale),
        group: 'editor',
        scope: 'editor',
        keywords: ['seek', 'detik', 'mundur'],
        shortcuts: [{ combo: 'Shift+ArrowLeft' }],
        run: () => {
          const st = editorStateRef.current;
          if (!st) return;
          seekToMs(snapMsToFrame(playheadMs - 1000, st.bounds.fps, st.bounds.sourceDurationMs));
        },
      },
      {
        id: 'editor.seekForward1s',
        title: t('palette.shortcutSeekForward1s', undefined, locale),
        group: 'editor',
        scope: 'editor',
        keywords: ['seek', 'detik', 'maju'],
        shortcuts: [{ combo: 'Shift+ArrowRight' }],
        run: () => {
          const st = editorStateRef.current;
          if (!st) return;
          seekToMs(snapMsToFrame(playheadMs + 1000, st.bounds.fps, st.bounds.sourceDurationMs));
        },
      },
      {
        id: 'editor.setIn',
        title: t('palette.shortcutSetIn', undefined, locale),
        group: 'editor',
        scope: 'editor',
        keywords: ['trim', 'in', 'awal'],
        shortcuts: [{ combo: 'I', display: 'I' }],
        run: () => {
          const st = editorStateRef.current;
          if (!st) return;
          dispatchCommand({
            type: 'setTrim',
            inMs: playheadMs,
            outMs: Math.max(playheadMs + 1, getTrimBounds(st.composition).outMs),
          });
        },
      },
      {
        id: 'editor.setOut',
        title: t('palette.shortcutSetOut', undefined, locale),
        group: 'editor',
        scope: 'editor',
        keywords: ['trim', 'out', 'akhir'],
        shortcuts: [{ combo: 'O', display: 'O' }],
        run: () => {
          const st = editorStateRef.current;
          if (!st) return;
          dispatchCommand({
            type: 'setTrim',
            inMs: Math.min(getTrimBounds(st.composition).inMs, playheadMs - 1),
            outMs: playheadMs,
          });
        },
      },
      {
        id: 'editor.jumpIn',
        title: t('palette.shortcutJumpIn', undefined, locale),
        group: 'editor',
        scope: 'editor',
        keywords: ['home', 'in'],
        shortcuts: [{ combo: 'Home' }],
        run: () => {
          const st = editorStateRef.current;
          if (!st) return;
          seekToMs(getTrimBounds(st.composition).inMs);
        },
      },
      {
        id: 'editor.jumpOut',
        title: t('palette.shortcutJumpOut', undefined, locale),
        group: 'editor',
        scope: 'editor',
        keywords: ['end', 'out'],
        shortcuts: [{ combo: 'End' }],
        run: () => {
          const st = editorStateRef.current;
          if (!st) return;
          seekToMs(getTrimBounds(st.composition).outMs);
        },
      },
      {
        id: 'editor.toggleLoop',
        title: t('palette.shortcutLoop', undefined, locale),
        group: 'editor',
        scope: 'editor',
        keywords: ['loop', 'ulang', 'putar'],
        shortcuts: [{ combo: 'L', display: 'L' }],
        run: () => {
          setLoopSelection((v) => !v);
        },
      },
      {
        id: 'editor.toggleCaptions',
        title: t('palette.shortcutToggleCaptions', undefined, locale),
        group: 'editor',
        scope: 'editor',
        keywords: ['caption', 'subtitle', 'tampilkan', 'sembunyikan'],
        shortcuts: [{ combo: 'C', display: 'C' }],
        run: () => {
          const st = editorStateRef.current;
          if (!st || isExportActiveRef.current) return;
          dispatchCommand({
            type: 'setCaptionsEnabled',
            enabled: !st.composition.captions.enabled,
          });
        },
      },
      {
        id: 'editor.generateCaptions',
        title: t('palette.shortcutGenerateCaptions', undefined, locale),
        group: 'editor',
        scope: 'editor',
        keywords: ['caption', 'otomatis', 'whisper', 'buat'],
        shortcuts: [{ combo: 'Mod+Shift+C', display: 'Ctrl+Shift+C' }],
        run: () => {
          setActiveTab('captions');
          setInspectorDrawerOpen(true);
          void startCaptionsRef.current();
        },
      },
      {
        id: 'editor.export',
        title: t('palette.shortcutExport', undefined, locale),
        group: 'editor',
        scope: 'editor',
        keywords: ['export', 'ekspor', 'render', 'mp4'],
        shortcuts: [{ combo: 'Mod+E', display: 'Ctrl+E' }],
        run: () => {
          if (!editorStateRef.current || isExportActiveRef.current) return;
          showExportConfirmRef.current();
        },
      },
      {
        id: 'editor.timelineZoomIn',
        title: t('palette.shortcutTimelineZoomIn', undefined, locale),
        group: 'editor',
        scope: 'editor',
        keywords: ['timeline', 'zoom', 'perbesar'],
        shortcuts: [{ combo: '=', display: '+' }],
        run: () => {
          setTimelineZoom((z) => Math.min(8, Math.round((z + 0.5) * 100) / 100));
        },
      },
      {
        id: 'editor.timelineZoomOut',
        title: t('palette.shortcutTimelineZoomOut', undefined, locale),
        group: 'editor',
        scope: 'editor',
        keywords: ['timeline', 'zoom', 'perkecil'],
        shortcuts: [{ combo: '-', display: '−' }],
        run: () => {
          setTimelineZoom((z) => Math.max(1, Math.round((z - 0.5) * 100) / 100));
        },
      },
      {
        id: 'editor.timelineFitSelection',
        title: t('palette.shortcutTimelineFit', undefined, locale),
        group: 'editor',
        scope: 'editor',
        keywords: ['timeline', 'fit', 'pas', 'pilihan'],
        shortcuts: [{ combo: '0', display: '0' }],
        run: () => {
          const st = editorStateRef.current;
          if (!st || st.bounds.sourceDurationMs <= 0) return;
          const trim = getTrimBounds(st.composition);
          const spanMs = Math.max(1000, trim.outMs - trim.inMs);
          const target = Math.max(
            1,
            Math.min(8, Math.round((st.bounds.sourceDurationMs / (spanMs * 1.4)) * 100) / 100)
          );
          setTimelineZoom(target);
        },
      },
    ],
    [
      dispatchCommand,
      handleRedo,
      handleUndo,
      locale,
      playheadMs,
      seekToMs,
      stepFrames,
      togglePlayPause,
    ]
  );
  useRegisterCommands('editor-view', editorCommands, { scopeWhenStandalone: 'editor' });

  // Interactive crop drag on 9:16 preview or overview box
  const cropCss = useMemo(() => {
    if (!media) {
      return cropRectToCssTransform(currentCrop, 270, 480, 1920, 1080);
    }
    return cropRectToCssTransform(currentCrop, 270, 480, media.width, media.height);
  }, [currentCrop, media]);

  const handlePreviewMouseDown = (ev: ReactMouseEvent<HTMLDivElement>) => {
    if (ev.button !== 0 || !media || isExportActive) return;
    ev.preventDefault();
    let lastX = ev.clientX;
    let lastY = ev.clientY;
    const containerW = Math.max(1, previewContainerRef.current?.clientWidth || 270);
    const containerH = Math.max(1, previewContainerRef.current?.clientHeight || 480);
    const transformScaleX = containerW / Math.max(1e-4, currentCrop.w);
    const transformScaleY = containerH / Math.max(1e-4, currentCrop.h);

    const onMove = (moveEv: MouseEvent) => {
      const dxPx = moveEv.clientX - lastX;
      const dyPx = moveEv.clientY - lastY;
      lastX = moveEv.clientX;
      lastY = moveEv.clientY;
      dispatchCommand({
        type: 'pan',
        dx: -dxPx / transformScaleX,
        dy: -dyPx / transformScaleY,
        coalesceKey: 'preview-pan',
      });
    };

    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const handleOverviewMouseDown = (ev: ReactMouseEvent<HTMLDivElement>) => {
    if (ev.button !== 0 || !media || isExportActive) return;
    ev.preventDefault();
    let lastX = ev.clientX;
    let lastY = ev.clientY;
    const boxW = Math.max(1, overviewContainerRef.current?.clientWidth || 320);
    const boxH = Math.max(1, overviewContainerRef.current?.clientHeight || 180);

    const onMove = (moveEv: MouseEvent) => {
      const dxPx = moveEv.clientX - lastX;
      const dyPx = moveEv.clientY - lastY;
      lastX = moveEv.clientX;
      lastY = moveEv.clientY;
      dispatchCommand({
        type: 'pan',
        dx: dxPx / boxW,
        dy: dyPx / boxH,
        coalesceKey: 'overview-pan',
      });
    };

    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const handlePreviewWheel = (ev: ReactWheelEvent<HTMLDivElement>) => {
    if (isExportActive) return;
    ev.preventDefault();
    const step = ev.deltaY < 0 ? 0.1 : -0.1;
    const nextZoom = Math.min(MAX_CROP_ZOOM, Math.max(MIN_CROP_ZOOM, cropZoom + step));
    dispatchCommand({ type: 'zoom', factor: nextZoom, coalesceKey: 'preview-wheel-zoom' });
  };

  const handleVideoDecodeError = () => {
    setDecodeError(true);
    setIsPlaying(false);
    void Promise.resolve(
      commands.recordWebviewError('editor-video', 'WebView HTMLVideoElement decode error', null)
    ).catch(() => undefined);
  };

  const handleReproxy = async () => {
    setReproxyLoading(true);
    try {
      if (onStartGenerate) {
        await onStartGenerate(project.id);
      } else {
        await commands.startGenerateJob(project.id);
      }
      onChangeRange(project);
    } finally {
      setReproxyLoading(false);
    }
  };

  // --- Export handlers ---
  const handleShowExportConfirm = useCallback(() => {
    setExportBusyError(null);
    setExportLiveEvent(null);
    setExportMode('confirm');
    if (!exportOutputDir) {
      void Promise.resolve(commands.getExportOutputDir?.())
        .then((res) => {
          if (res && res.status === 'ok') setExportOutputDir(res.data);
        })
        .catch(() => undefined);
    }
  }, [exportOutputDir]);

  showExportConfirmRef.current = handleShowExportConfirm;

  const handleStartExport = useCallback(async () => {
    setExportBusyError(null);
    // Flush save first
    if (editorStateRef.current?.dirty) {
      const ok = await flushSave();
      if (!ok) return;
    }
    const res = await commands.startExportJob(project.id, exportOutputDir || null);
    if (res.status === 'ok') {
      setExportJob(res.data);
      setExportMode('running');
    } else {
      setExportBusyError(res.error);
    }
  }, [exportOutputDir, flushSave, project.id]);

  const handleCancelExport = useCallback(
    async (jobId: string) => {
      const res = await commands.cancelJob(jobId);
      if (res.status === 'ok') {
        setExportMode('cancelled');
        void Promise.resolve(commands.listExportJobs?.(project.id))
          .then((histRes) => {
            if (histRes && histRes.status === 'ok') setExportHistory(histRes.data);
          })
          .catch(() => undefined);
      }
    },
    [project.id]
  );

  const handleRetryExport = useCallback(async (jobId: string) => {
    setExportBusyError(null);
    const res = await commands.retryExportJob(jobId);
    if (res.status === 'ok') {
      setExportJob(res.data);
      setExportLiveEvent(null);
      setExportMode('running');
    } else {
      setExportBusyError(res.error);
    }
  }, []);

  const handleOpenExportFolder = useCallback(async (folderPath: string) => {
    await commands.openExportFolder(folderPath);
  }, []);

  const handlePlayExportedFile = useCallback(async (filePath: string) => {
    await commands.playExportedFile(filePath);
  }, []);

  const handleExportAgain = useCallback(() => {
    setExportJob(null);
    setExportLiveEvent(null);
    setExportBusyError(null);
    setExportMode('confirm');
  }, []);

  const handleDismissExport = useCallback(() => {
    setExportMode(null);
    setExportJob(null);
    setExportLiveEvent(null);
    setExportBusyError(null);
  }, []);

  const exportDurationMs = Math.max(0, currentTrim.outMs - currentTrim.inMs);
  const exportEstimatedSizeBytes = useMemo(() => {
    const compExport = editorState?.composition.export;
    const preset = compExport?.preset === 'small_file' ? 'small_file' : 'standard';
    const audioKbps = compExport?.audioKbps ?? 160;
    return estimateExportOutputSizeBytes(exportDurationMs, preset, audioKbps);
  }, [editorState?.composition.export, exportDurationMs]);
  const exportEstimatedTimeSeconds = useMemo(
    () => Math.max(3, Math.round(exportDurationMs / 1000 + 3)),
    [exportDurationMs]
  );

  // Refresh pre-start caption ETA preview when trim duration or active tab changes
  useEffect(() => {
    if (typeof commands.estimateCaptionsEta !== 'function') return undefined;
    let disposed = false;
    const secs = Math.max(1, exportDurationMs / 1000);
    const timer = setTimeout(() => {
      void Promise.resolve(commands.estimateCaptionsEta(project.id, secs))
        .then((res) => {
          if (!disposed && res.status === 'ok') {
            setCaptionsEtaPreview(res.data);
          }
        })
        .catch(() => undefined);
    }, 150);
    return () => {
      disposed = true;
      clearTimeout(timer);
    };
  }, [exportDurationMs, project.id]);

  const handleStartCaptions = useCallback(async () => {
    if (isExportActiveRef.current) return;
    setCaptionBusyError(null);
    if (editorStateRef.current?.dirty) {
      const ok = await flushSave();
      if (!ok) return;
    }
    const lang = editorStateRef.current?.composition.captions.language ?? 'id';
    const res = await commands.startCaptionsJob(project.id, lang);
    if (res.status === 'ok') {
      setCaptionLiveEvent(null);
      setCaptionJob(res.data);
    } else {
      setCaptionBusyError(res.error);
    }
  }, [flushSave, project.id]);

  startCaptionsRef.current = handleStartCaptions;

  const handleCancelCaptions = useCallback(async (jobId: string) => {
    const res = await commands.cancelJob(jobId);
    if (res.status === 'ok') {
      setCaptionJob((prev) =>
        prev && prev.id === jobId ? { ...prev, status: 'cancelled' } : prev
      );
    }
  }, []);

  const playheadOutputMs = Math.max(0, playheadMs - currentTrim.inMs);

  const handleRunAccuratePreview = useCallback(async () => {
    const current = editorStateRef.current;
    if (!current || isExportActiveRef.current) return;
    setAccuratePreviewLoading(true);
    setAccuratePreviewError(null);
    try {
      const res = await commands.previewCaptionsClip(
        project.id,
        JSON.stringify(current.composition),
        Math.round(playheadOutputMs)
      );
      if (res.status === 'ok') {
        setAccuratePreviewOutcome(res.data);
      } else {
        setAccuratePreviewError(res.error);
      }
    } catch (err: unknown) {
      setAccuratePreviewError({
        code: 'E_RENDER_FAILED',
        message_key: 'err.E_RENDER_FAILED.body',
        message: err instanceof Error ? err.message : String(err),
        detail: err instanceof Error ? err.message : String(err),
        disk_bounds: null,
      });
    } finally {
      setAccuratePreviewLoading(false);
    }
  }, [playheadOutputMs, project.id]);

  const accuratePreviewUrl = useMemo(
    () =>
      accuratePreviewOutcome
        ? buildWorkspaceAssetUrl(workspaceRoot, accuratePreviewOutcome.relPath)
        : null,
    [accuratePreviewOutcome, workspaceRoot]
  );

  const activeCaptionCues = useMemo(() => {
    const cap = editorState?.composition.captions;
    if (!cap || !cap.enabled || cap.words.length === 0) return [];
    return groupCaptionWordsIntoCues(cap.words, cap.style);
  }, [editorState?.composition.captions]);

  const activeCaptionCue = useMemo(
    () =>
      activeCaptionCues.find((c) => playheadOutputMs >= c.t0 && playheadOutputMs <= c.t1) ?? null,
    [activeCaptionCues, playheadOutputMs]
  );

  const handleNavigateRequest = async (dest: 'home' | 'range') => {
    if (editorState?.dirty || saveStatus === 'error') {
      const ok = await flushSave();
      if (!ok) {
        setPendingNav(dest);
        return;
      }
    }
    if (dest === 'home') onBackHome();
    else onChangeRange(project);
  };

  const playableAssetUrl = useMemo(() => {
    if (!media || !media.playable_rel_path) return null;
    return buildWorkspaceAssetUrl(workspaceRoot, media.playable_rel_path);
  }, [media, workspaceRoot]);

  const saveLabelKey =
    saveStatus === 'saving'
      ? 'editor.saveStatus.saving'
      : saveStatus === 'dirty'
        ? 'editor.saveStatus.dirty'
        : saveStatus === 'error'
          ? 'editor.saveStatus.error'
          : 'editor.saveStatus.saved';

  const saveBadgeTone =
    saveStatus === 'error'
      ? 'danger'
      : saveStatus === 'saving' || saveStatus === 'dirty'
        ? 'warning'
        : 'accent';

  const qualityInfo = media
    ? evaluateCropSourceQuality(currentCrop, media.width, media.height)
    : null;
  const qualityTierKey =
    qualityInfo?.tier === 'baik'
      ? 'editor.preview.qualityTierBaik'
      : qualityInfo?.tier === 'sedang'
        ? 'editor.preview.qualityTierSedang'
        : 'editor.preview.qualityTierBuram';
  const qualityChipTone =
    qualityInfo?.tier === 'baik' ? 'accent' : qualityInfo?.tier === 'sedang' ? 'warning' : 'danger';
  const formattedUpscale = qualityInfo
    ? locale === 'id'
      ? qualityInfo.effectiveUpscaleFactor.toFixed(1).replace('.', ',')
      : qualityInfo.effectiveUpscaleFactor.toFixed(1)
    : '1,0';
  const selectedDurationMs = Math.max(0, currentTrim.outMs - currentTrim.inMs);

  const inspectorBody =
    !media || !editorState ? null : activeTab === 'frame' ? (
      <div className="flex flex-col flex-1 min-h-0 gap-4">
        {/* Layout selector */}
        <div className="space-y-2">
          <div className="text-[11px] font-medium uppercase tracking-wider text-kw-text-muted">
            {t('editor.layout.title', undefined, locale)}
          </div>
          <div
            className="grid grid-cols-3 gap-1.5"
            role="group"
            aria-label={t('editor.layout.title', undefined, locale)}
          >
            <button
              type="button"
              data-testid="layout-option-fill"
              aria-pressed="true"
              className="flex flex-col items-center justify-center gap-0.5 rounded-kw-md border border-kw-accent bg-kw-accent-weak px-2 py-2 text-[11px] font-medium text-kw-accent"
            >
              <span>{t('editor.layout.fill', undefined, locale)}</span>
            </button>
            <button
              type="button"
              data-testid="layout-option-split"
              disabled
              className="flex flex-col items-center justify-center gap-0.5 rounded-kw-md border border-kw-border-subtle bg-kw-surface-elevated/40 px-2 py-2 text-[11px] text-kw-text-subtle cursor-not-allowed"
            >
              <span>{t('editor.layout.split', undefined, locale)}</span>
              <span className="text-[9px] text-kw-text-subtle">
                {t('editor.tabs.soonBadge', undefined, locale)}
              </span>
            </button>
            <button
              type="button"
              data-testid="layout-option-blur-fit"
              disabled
              className="flex flex-col items-center justify-center gap-0.5 rounded-kw-md border border-kw-border-subtle bg-kw-surface-elevated/40 px-2 py-2 text-[11px] text-kw-text-subtle cursor-not-allowed"
            >
              <span>{t('editor.layout.blurFit', undefined, locale)}</span>
              <span className="text-[9px] text-kw-text-subtle">
                {t('editor.tabs.soonBadge', undefined, locale)}
              </span>
            </button>
          </div>
        </div>

        {/* Zoom slider + numeric field + Tengah / Reset */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="editor-crop-zoom-input"
              className="text-[11px] font-medium uppercase tracking-wider text-kw-text-muted"
            >
              {t('editor.preview.zoom', undefined, locale)}
            </label>
            <div className="flex items-center gap-1">
              <input
                id="editor-crop-zoom-input"
                type="number"
                data-testid="crop-zoom-input"
                aria-label={t('editor.preview.zoom', undefined, locale)}
                disabled={isExportActive}
                min={MIN_CROP_ZOOM}
                max={MAX_CROP_ZOOM}
                step={0.05}
                value={Number(cropZoom.toFixed(2))}
                onChange={(ev) => {
                  const raw = Number(ev.target.value);
                  if (!Number.isFinite(raw)) return;
                  const clamped = Math.min(MAX_CROP_ZOOM, Math.max(MIN_CROP_ZOOM, raw));
                  dispatchCommand({
                    type: 'zoom',
                    factor: clamped,
                    coalesceKey: 'number-zoom',
                  });
                }}
                className="w-16 rounded-kw-sm border border-kw-border bg-kw-bg px-1.5 py-0.5 text-right font-mono kw-tnum text-[12px] text-kw-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-kw-accent disabled:opacity-40"
              />
              <span className="text-[11px] font-mono text-kw-text-muted">×</span>
            </div>
          </div>

          <input
            type="range"
            data-testid="crop-zoom-slider"
            aria-label={t('editor.preview.zoom', undefined, locale)}
            disabled={isExportActive}
            min={MIN_CROP_ZOOM}
            max={MAX_CROP_ZOOM}
            step={0.05}
            value={cropZoom}
            onChange={(ev) =>
              dispatchCommand({
                type: 'zoom',
                factor: Number(ev.target.value),
                coalesceKey: 'slider-zoom',
              })
            }
            className="w-full accent-kw-accent disabled:opacity-40"
          />

          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="28"
              className="flex-1"
              data-testid="btn-crop-center"
              disabled={isExportActive}
              onClick={() => dispatchCommand({ type: 'centerCrop' })}
            >
              {t('editor.preview.center', undefined, locale)}
            </Button>
            <Button
              variant="secondary"
              size="28"
              className="flex-1"
              data-testid="btn-crop-reset"
              disabled={isExportActive}
              onClick={() => dispatchCommand({ type: 'resetCrop' })}
            >
              {t('editor.preview.reset', undefined, locale)}
            </Button>
          </div>
        </div>

        {/* Full-source overview (draggable crop rect) */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-medium text-kw-text-muted">
              {t('editor.preview.overviewTitle', undefined, locale)}
            </span>
            <span className="font-mono kw-tnum text-kw-text-subtle">
              {media.width}×{media.height}
            </span>
          </div>

          <div
            ref={overviewContainerRef}
            data-testid="editor-overview-container"
            className="relative w-full aspect-video bg-black rounded-kw-md border border-kw-border overflow-hidden"
          >
            <canvas
              ref={overviewCanvasRef}
              data-testid="editor-overview-canvas"
              width={480}
              height={270}
              className="w-full h-full block"
            />
            <div
              data-testid="editor-overview-crop-box"
              onMouseDown={handleOverviewMouseDown}
              style={{
                left: `${currentCrop.x * 100}%`,
                top: `${currentCrop.y * 100}%`,
                width: `${currentCrop.w * 100}%`,
                height: `${currentCrop.h * 100}%`,
              }}
              className="absolute border-2 border-kw-accent bg-kw-accent-weak cursor-move"
            />
          </div>
          <p className="text-[11px] leading-4 text-kw-text-subtle">
            {t('editor.preview.overviewHint', undefined, locale)}
          </p>
        </div>

        {/* Source quality indicator pinned near bottom */}
        {qualityInfo && (
          <div className="mt-auto pt-3 border-t border-kw-border-subtle space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span data-testid="crop-quality-badge" className="inline-flex">
                <Chip tone={qualityChipTone} dot mono>
                  {t(
                    'editor.preview.qualityLabel',
                    {
                      tier: t(qualityTierKey, undefined, locale),
                      factor: formattedUpscale,
                    },
                    locale
                  )}
                </Chip>
              </span>
            </div>
            <p className="text-[11px] leading-4 text-kw-text-subtle">
              {t('editor.preview.zoomSharpnessHint', undefined, locale)}
            </p>
          </div>
        )}
      </div>
    ) : (
      <EditorCaptionPanel
        locale={locale}
        composition={editorState.composition}
        playheadOutputMs={playheadOutputMs}
        etaPreview={captionsEtaPreview}
        captionJob={captionJob}
        captionLiveEvent={captionLiveEvent}
        captionBusyError={captionBusyError}
        accuratePreviewLoading={accuratePreviewLoading}
        accuratePreviewOutcome={accuratePreviewOutcome}
        accuratePreviewUrl={accuratePreviewUrl}
        accuratePreviewError={accuratePreviewError}
        editingDisabled={isExportActive}
        onDispatch={dispatchCommand}
        onGenerateCaptions={handleStartCaptions}
        onCancelCaptions={handleCancelCaptions}
        onSeekToOutputMs={(outMs) => seekToMs(currentTrim.inMs + outMs)}
        onRunAccuratePreview={handleRunAccuratePreview}
        onCloseAccuratePreview={() => setAccuratePreviewOutcome(null)}
        onOpenDiagnostics={onOpenDiagnostics}
      />
    );

  return (
    <section
      data-testid="editor-view"
      className="h-full min-h-0 flex flex-col bg-kw-bg text-kw-text overflow-hidden"
    >
      {/* 52px Top Bar */}
      <header className="h-[52px] shrink-0 border-b border-kw-border bg-kw-surface px-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Logo variant="mark" size={20} className="shrink-0" />
          <Button
            variant="ghost"
            size="28"
            data-testid="btn-editor-back-home"
            onClick={() => void handleNavigateRequest('home')}
          >
            ← {t('editor.backHome', undefined, locale)}
          </Button>
          <span className="text-kw-border-subtle shrink-0">/</span>
          <h2 className="text-[13px] font-semibold text-kw-text truncate max-w-[180px] sm:max-w-[300px]">
            {project.title}
          </h2>
          <Button
            variant="ghost"
            size="28"
            data-testid="btn-editor-change-range"
            disabled={isExportActive}
            onClick={() => void handleNavigateRequest('range')}
            className="hidden sm:inline-flex"
          >
            {t('editor.changeRange', undefined, locale)}
          </Button>
          <span data-testid="editor-save-status" className="shrink-0">
            <Chip tone={saveBadgeTone} dot>
              {t(saveLabelKey, undefined, locale)}
            </Chip>
          </span>
          {saveStatus === 'error' && (
            <Button variant="secondary" size="28" onClick={() => void flushSave()}>
              {t('job.actionRetry', undefined, locale)}
            </Button>
          )}
          {media && (
            <span className="hidden xl:inline-flex">
              <Chip tone="neutral" mono>
                {media.using_proxy
                  ? t('editor.proxyBadge', undefined, locale)
                  : t('editor.originalBadge', undefined, locale)}
              </Chip>
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <Button
            variant="secondary"
            size="28"
            data-testid="btn-undo"
            disabled={isExportActive || !editorState || editorState.undoStack.length === 0}
            onClick={handleUndo}
            leftIcon={<Undo2 className="h-3.5 w-3.5" aria-hidden="true" />}
          >
            <span className="hidden sm:inline">{t('editor.undo', undefined, locale)}</span>
          </Button>
          <Button
            variant="secondary"
            size="28"
            data-testid="btn-redo"
            disabled={isExportActive || !editorState || editorState.redoStack.length === 0}
            onClick={handleRedo}
            leftIcon={<Redo2 className="h-3.5 w-3.5" aria-hidden="true" />}
          >
            <span className="hidden sm:inline">{t('editor.redo', undefined, locale)}</span>
          </Button>
          <IconButton
            className="min-[1100px]:hidden"
            data-testid="btn-inspector-toggle"
            label={t('editor.layout.inspectorToggle', undefined, locale)}
            aria-pressed={inspectorDrawerOpen}
            onClick={() => setInspectorDrawerOpen((v) => !v)}
            icon={<PanelRight className="h-4 w-4" aria-hidden="true" />}
          />
          <Button
            variant="primary"
            size="28"
            data-testid="btn-export"
            disabled={isExportActive || !editorState}
            onClick={handleShowExportConfirm}
          >
            {t('editor.exportButton', undefined, locale)}
          </Button>
        </div>
      </header>

      {/* Banners / Export Status / Errors */}
      {(exportMode !== null ||
        exportHistory.length > 0 ||
        saveError ||
        loadError ||
        decodeError ||
        isExportActive) && (
        <div className="shrink-0 max-h-[42vh] overflow-y-auto px-3 pt-2 space-y-2">
          {isExportActive && exportMode !== 'running' && (
            <div className="text-[11px] text-kw-warning px-2">
              {t('editor.export.editingBlockedNotice', undefined, locale)}
            </div>
          )}

          {(exportMode !== null || exportHistory.length > 0) && (
            <ExportPanel
              locale={locale}
              mode={exportMode}
              job={exportJob}
              liveEvent={exportLiveEvent}
              outputDir={exportOutputDir}
              estimatedSizeBytes={exportEstimatedSizeBytes}
              estimatedTimeSeconds={exportEstimatedTimeSeconds}
              encoderLabel={exportEncoderLabel}
              clipDurationMs={exportDurationMs}
              onStartExport={handleStartExport}
              onCancelExport={handleCancelExport}
              onRetryExport={handleRetryExport}
              onOpenFolder={handleOpenExportFolder}
              onPlayFile={handlePlayExportedFile}
              onExportAgain={handleExportAgain}
              onViewInClips={onOpenClips}
              onDismiss={handleDismissExport}
              onOpenDiagnostics={onOpenDiagnostics}
              busyError={exportBusyError}
              exportHistory={exportHistory}
            />
          )}

          {saveError && (
            <Banner
              testId="editor-save-error-banner"
              locale={locale}
              error={toErrorBannerModel(saveError, locale, [
                {
                  label: t('job.actionRetry', undefined, locale),
                  variant: 'primary',
                  onClick: () => void flushSave(),
                },
              ])}
              onOpenDiagnostics={onOpenDiagnostics}
            />
          )}

          {loadError && !loading && (
            <Banner
              testId="editor-load-error-banner"
              locale={locale}
              error={toErrorBannerModel(loadError, locale, [
                {
                  label: t('job.actionRetry', undefined, locale),
                  variant: 'primary',
                  onClick: () => void loadMedia(),
                },
              ])}
              onOpenDiagnostics={onOpenDiagnostics}
            />
          )}

          {decodeError && !loading && media && (
            <Banner
              testId="editor-decode-error-banner"
              locale={locale}
              error={{
                code: 'E_VERIFY_FAILED',
                title: t('editor.errors.decodeErrorTitle', undefined, locale),
                message: t('editor.errors.decodeErrorBody', undefined, locale),
                actions: [
                  {
                    label: t('editor.errors.redownloadAction', undefined, locale),
                    variant: 'primary',
                    onClick: () => onChangeRange(project),
                  },
                ],
              }}
              onOpenDiagnostics={onOpenDiagnostics}
            />
          )}
        </div>
      )}

      {/* Unsaved navigation guard Dialog */}
      <Dialog
        open={Boolean(pendingNav)}
        onClose={() => setPendingNav(null)}
        locale={locale}
        data-testid="editor-unsaved-guard"
        title={t('editor.unsavedGuard.title', undefined, locale)}
        description={t('editor.unsavedGuard.body', undefined, locale)}
        footer={
          <>
            <Button
              variant="secondary"
              size="32"
              data-testid="btn-guard-stay"
              onClick={() => setPendingNav(null)}
            >
              {t('editor.unsavedGuard.stay', undefined, locale)}
            </Button>
            <Button
              variant="primary"
              size="32"
              data-testid="btn-guard-leave"
              onClick={() => {
                const dest = pendingNav;
                setPendingNav(null);
                if (dest === 'home') onBackHome();
                else if (dest === 'range') onChangeRange(project);
              }}
            >
              {t('editor.unsavedGuard.leaveAnyway', undefined, locale)}
            </Button>
          </>
        }
      >
        <span className="text-[12px] text-kw-text-muted">
          {t('editor.unsavedGuard.body', undefined, locale)}
        </span>
      </Dialog>

      {/* Loading skeleton */}
      {loading && (
        <div
          data-testid="editor-loading"
          className="flex-1 min-h-0 flex items-center justify-center p-6"
        >
          <div className="w-full max-w-3xl space-y-3">
            <Skeleton className="h-[360px] w-full rounded-kw-lg" />
            <Skeleton className="h-[140px] w-full rounded-kw-lg" />
            <p className="text-[12px] text-kw-text-muted text-center">
              {t('editor.loadingMedia', undefined, locale)}
            </p>
          </div>
        </div>
      )}

      {/* Media Missing State */}
      {!loading && media?.media_missing && (
        <div className="flex-1 min-h-0 flex items-center justify-center p-6">
          <Panel
            data-testid="editor-media-missing-card"
            role="alert"
            className="max-w-md w-full border-kw-warning/45 bg-kw-warning-weak space-y-3"
          >
            <h3 className="text-[15px] font-semibold text-kw-warning">
              {t('editor.errors.mediaMissingTitle', undefined, locale)}
            </h3>
            <p className="text-[13px] text-kw-text">
              {t('editor.errors.mediaMissingBody', undefined, locale)}
            </p>
            <Button
              variant="primary"
              size="32"
              data-testid="btn-redownload"
              onClick={() => onChangeRange(project)}
            >
              {t('editor.errors.redownloadAction', undefined, locale)}
            </Button>
          </Panel>
        </div>
      )}

      {/* Proxy Missing State */}
      {!loading && media && !media.media_missing && media.proxy_missing && (
        <div className="flex-1 min-h-0 flex items-center justify-center p-6">
          <Panel
            data-testid="editor-proxy-missing-card"
            role="alert"
            className="max-w-md w-full border-kw-warning/45 bg-kw-warning-weak space-y-3"
          >
            <h3 className="text-[15px] font-semibold text-kw-warning">
              {t('editor.errors.proxyMissingTitle', undefined, locale)}
            </h3>
            <p className="text-[13px] text-kw-text">
              {t('editor.errors.proxyMissingBody', undefined, locale)}
            </p>
            <Button
              variant="primary"
              size="32"
              data-testid="btn-reproxy"
              loading={reproxyLoading}
              onClick={() => void handleReproxy()}
            >
              {t('editor.errors.reproxyAction', undefined, locale)}
            </Button>
          </Panel>
        </div>
      )}

      {/* Main Editor Workspace */}
      {!loading && media && !media.media_missing && !media.proxy_missing && editorState && (
        <>
          <div className="flex-1 min-h-0 flex relative overflow-hidden">
            {/* 72px Left Tool Rail */}
            <nav
              role="tablist"
              aria-label={t('editor.tabs.frame', undefined, locale)}
              className="w-[72px] shrink-0 border-r border-kw-border bg-kw-surface flex flex-col items-center py-2.5 gap-1.5"
            >
              <button
                type="button"
                role="tab"
                data-testid="tab-frame"
                aria-label={t('editor.tabs.frame', undefined, locale)}
                aria-selected={activeTab === 'frame'}
                onClick={() => {
                  setActiveTab('frame');
                  if (!isDesktopInspector) setInspectorDrawerOpen(true);
                }}
                className={`w-[58px] py-2 rounded-kw-md flex flex-col items-center gap-1 text-[10px] font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-kw-accent ${
                  activeTab === 'frame'
                    ? 'bg-kw-accent-weak text-kw-accent border border-kw-accent/40'
                    : 'text-kw-text-muted hover:text-kw-text hover:bg-kw-surface-elevated border border-transparent'
                }`}
              >
                <Frame className="h-4 w-4" aria-hidden="true" />
                <span>{t('editor.tabs.frameShort', undefined, locale)}</span>
              </button>

              <button
                type="button"
                role="tab"
                data-testid="tab-captions"
                aria-selected={activeTab === 'captions'}
                onClick={() => {
                  setActiveTab('captions');
                  if (!isDesktopInspector) setInspectorDrawerOpen(true);
                }}
                className={`relative w-[58px] py-2 rounded-kw-md flex flex-col items-center gap-1 text-[10px] font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-kw-accent ${
                  activeTab === 'captions'
                    ? 'bg-kw-accent-weak text-kw-accent border border-kw-accent/40'
                    : 'text-kw-text-muted hover:text-kw-text hover:bg-kw-surface-elevated border border-transparent'
                }`}
              >
                <Captions className="h-4 w-4" aria-hidden="true" />
                <span>{t('editor.tabs.captions', undefined, locale)}</span>
                {editorState.composition.captions.status === 'stale' && (
                  <span
                    className="absolute top-1.5 right-2 h-1.5 w-1.5 rounded-full bg-kw-warning"
                    aria-hidden="true"
                  />
                )}
              </button>

              <button
                type="button"
                disabled
                data-testid="tab-template-disabled"
                className="w-[58px] py-2 rounded-kw-md flex flex-col items-center gap-0.5 text-[10px] text-kw-text-subtle cursor-not-allowed border border-transparent"
              >
                <LayoutTemplate className="h-4 w-4" aria-hidden="true" />
                <span>{t('editor.tabs.template', undefined, locale)}</span>
                <span className="text-[9px]">{t('editor.tabs.soonBadge', undefined, locale)}</span>
              </button>

              <button
                type="button"
                disabled
                data-testid="tab-audio-disabled"
                className="w-[58px] py-2 rounded-kw-md flex flex-col items-center gap-0.5 text-[10px] text-kw-text-subtle cursor-not-allowed border border-transparent"
              >
                <AudioLines className="h-4 w-4" aria-hidden="true" />
                <span>{t('editor.tabs.audio', undefined, locale)}</span>
                <span className="text-[9px]">{t('editor.tabs.soonBadge', undefined, locale)}</span>
              </button>
            </nav>

            {/* Center: 9:16 Preview + Transport */}
            <div className="flex-1 min-w-0 min-h-0 flex flex-col items-center justify-between px-3 py-2.5 gap-2 overflow-hidden bg-kw-bg">
              <div className="flex-1 min-h-0 w-full flex items-center justify-center overflow-hidden">
                <div
                  ref={previewContainerRef}
                  data-testid="editor-preview-viewport"
                  onMouseDown={handlePreviewMouseDown}
                  onWheel={handlePreviewWheel}
                  style={{ containerType: 'size' }}
                  className="relative h-full max-h-full max-w-full aspect-[9/16] bg-black rounded-kw-lg border border-kw-border overflow-hidden cursor-grab active:cursor-grabbing select-none"
                >
                  <video
                    ref={videoRef}
                    data-testid="editor-video"
                    src={playableAssetUrl ?? undefined}
                    playsInline
                    preload="metadata"
                    onError={handleVideoDecodeError}
                    style={{
                      width: `${cropCss.widthPct}%`,
                      height: `${cropCss.heightPct}%`,
                      maxWidth: 'none',
                      maxHeight: 'none',
                      transform: cropCss.cssTransform,
                    }}
                    className="block object-fill pointer-events-none"
                  />
                  {editorState.composition.captions.enabled && activeCaptionCue && (
                    <div
                      data-testid="editor-caption-overlay"
                      className="pointer-events-none absolute inset-x-0 px-[7.5%] flex flex-col items-center text-center leading-tight"
                      style={(() => {
                        const st = editorState.composition.captions.style;
                        const safePct = clampSafeOffsetYPct(st.positionAnchor, st.offsetYPct);
                        const posStyle: Record<string, string | number> = {
                          fontFamily: `'${st.fontFamily}', sans-serif`,
                          fontSize: `${st.fontSizePct}cqh`,
                          fontWeight: st.weight,
                          color: st.color,
                        };
                        if (st.positionAnchor === 'top') {
                          posStyle.top = `${safePct}%`;
                        } else if (st.positionAnchor === 'center') {
                          posStyle.top = '50%';
                          posStyle.transform = 'translateY(-50%)';
                        } else {
                          posStyle.bottom = `${safePct}%`;
                        }
                        const isBox = !st.shadow && st.outlinePx >= 7;
                        if (!isBox) {
                          const px = Math.max(0.5, st.outlinePx * 0.28);
                          posStyle.textShadow = st.shadow
                            ? `0 0 ${px}px ${st.outlineColor}, 0 2px 3px rgba(0,0,0,0.85)`
                            : `0 0 ${px}px ${st.outlineColor}`;
                        }
                        return posStyle;
                      })()}
                    >
                      {(() => {
                        const st = editorState.composition.captions.style;
                        const isBox = !st.shadow && st.outlinePx >= 7;
                        const effAnim = effectiveCaptionAnimation(
                          st.animation,
                          editorState.composition.captions.words
                        );
                        return (
                          <div
                            className="space-y-0.5 rounded px-1.5 py-0.5"
                            style={isBox ? { backgroundColor: st.outlineColor } : undefined}
                          >
                            {activeCaptionCue.lines.map((line, lineIdx) => (
                              <div key={`ov-line-${lineIdx}`} className="whitespace-pre-wrap">
                                {line.words.map((w, wIdx) => {
                                  const highlighted =
                                    effAnim === 'word_highlight' && playheadOutputMs >= w.t0;
                                  return (
                                    <span
                                      key={w.id}
                                      style={{
                                        color: highlighted ? st.highlightColor : st.color,
                                      }}
                                    >
                                      {wIdx > 0 ? ' ' : ''}
                                      {w.text}
                                    </span>
                                  );
                                })}
                              </div>
                            ))}
                          </div>
                        );
                      })()}
                    </div>
                  )}
                </div>
              </div>

              {/* Compact Transport Bar */}
              <div className="w-full max-w-2xl shrink-0 bg-kw-surface border border-kw-border rounded-kw-lg px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-2 text-[12px]">
                <div className="flex items-center gap-1">
                  <IconButton
                    data-testid="btn-jump-in"
                    label={t('editor.transport.jumpIn', undefined, locale)}
                    onClick={() => seekToMs(currentTrim.inMs)}
                    icon={<SkipBack className="h-3.5 w-3.5" aria-hidden="true" />}
                  />
                  <Button
                    variant="primary"
                    size="28"
                    data-testid="btn-play-pause"
                    onClick={() => void togglePlayPause()}
                    leftIcon={
                      isPlaying ? (
                        <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <Play className="h-3.5 w-3.5" aria-hidden="true" />
                      )
                    }
                  >
                    {isPlaying
                      ? t('editor.transport.pause', undefined, locale)
                      : t('editor.transport.play', undefined, locale)}
                  </Button>
                  <IconButton
                    data-testid="btn-jump-out"
                    label={t('editor.transport.jumpOut', undefined, locale)}
                    onClick={() => seekToMs(currentTrim.outMs)}
                    icon={<SkipForward className="h-3.5 w-3.5" aria-hidden="true" />}
                  />

                  <div className="hidden md:flex items-center gap-0.5 ml-1">
                    <Button
                      variant="ghost"
                      size="28"
                      data-testid="btn-playhead-prev-sec"
                      className="font-mono kw-tnum px-1.5 text-[11px]"
                      onClick={() =>
                        seekToMs(
                          snapMsToFrame(
                            playheadMs - 1000,
                            editorState.bounds.fps,
                            editorState.bounds.sourceDurationMs
                          )
                        )
                      }
                    >
                      {t('editor.transport.prevSecond', undefined, locale)}
                    </Button>
                    <Button
                      variant="ghost"
                      size="28"
                      data-testid="btn-playhead-prev-frame"
                      className="font-mono kw-tnum px-1.5 text-[11px]"
                      onClick={() => stepFrames(-1)}
                    >
                      {t('editor.transport.prevFrame', undefined, locale)}
                    </Button>
                    <Button
                      variant="ghost"
                      size="28"
                      data-testid="btn-playhead-next-frame"
                      className="font-mono kw-tnum px-1.5 text-[11px]"
                      onClick={() => stepFrames(1)}
                    >
                      {t('editor.transport.nextFrame', undefined, locale)}
                    </Button>
                    <Button
                      variant="ghost"
                      size="28"
                      data-testid="btn-playhead-next-sec"
                      className="font-mono kw-tnum px-1.5 text-[11px]"
                      onClick={() =>
                        seekToMs(
                          snapMsToFrame(
                            playheadMs + 1000,
                            editorState.bounds.fps,
                            editorState.bounds.sourceDurationMs
                          )
                        )
                      }
                    >
                      {t('editor.transport.nextSecond', undefined, locale)}
                    </Button>
                  </div>
                </div>

                {/* Mono Timecode Summary */}
                <div
                  data-testid="transport-timecodes"
                  className="hidden sm:flex items-center gap-2 font-mono kw-tnum text-[11px] text-kw-text-muted"
                >
                  <span className="text-kw-text font-medium">
                    {formatFrameTimecodeMs(playheadMs)}
                  </span>
                  <span className="text-kw-border-subtle">·</span>
                  <span>
                    {formatFrameTimecodeMs(currentTrim.inMs)}–
                    {formatFrameTimecodeMs(currentTrim.outMs)}
                  </span>
                  <span className="text-kw-border-subtle">·</span>
                  <span className="text-kw-accent">
                    {formatFrameTimecodeMs(selectedDurationMs)}
                  </span>
                </div>

                <div className="flex items-center gap-1">
                  <IconButton
                    data-testid="btn-loop-toggle"
                    label={t('editor.transport.loopSelection', undefined, locale)}
                    aria-pressed={loopSelection}
                    onClick={() => setLoopSelection((v) => !v)}
                    className={
                      loopSelection
                        ? 'bg-kw-accent-weak text-kw-accent border border-kw-accent/40'
                        : undefined
                    }
                    icon={<Repeat className="h-3.5 w-3.5" aria-hidden="true" />}
                  />
                  <IconButton
                    data-testid="btn-mute-toggle"
                    label={
                      muted
                        ? t('editor.transport.unmute', undefined, locale)
                        : t('editor.transport.mute', undefined, locale)
                    }
                    aria-pressed={muted}
                    onClick={() => setMuted((v) => !v)}
                    icon={
                      muted ? (
                        <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                      )
                    }
                  />
                  <div className="flex items-center gap-0.5 ml-1">
                    {([0.5, 1, 2] as const).map((r) => (
                      <button
                        key={r}
                        type="button"
                        data-testid={`btn-rate-${r}`}
                        onClick={() => setPlaybackRate(r)}
                        className={`px-1.5 py-0.5 rounded-kw-sm border font-mono kw-tnum text-[11px] transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-kw-accent ${
                          playbackRate === r
                            ? 'bg-kw-accent-weak border-kw-accent text-kw-accent font-medium'
                            : 'bg-transparent border-kw-border-subtle text-kw-text-muted hover:text-kw-text'
                        }`}
                      >
                        {r}×
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Right 300px Inspector (single DOM mount: persistent >= 1100px, overlay drawer < 1100px) */}
            {isDesktopInspector ? (
              <aside
                data-testid="editor-inspector"
                aria-label={
                  activeTab === 'frame'
                    ? t('editor.tabs.frame', undefined, locale)
                    : t('editor.tabs.captions', undefined, locale)
                }
                className="flex w-[300px] shrink-0 border-l border-kw-border bg-kw-surface flex-col overflow-y-auto p-3.5"
              >
                {inspectorBody}
              </aside>
            ) : (
              inspectorDrawerOpen && (
                <div
                  data-testid="editor-inspector-drawer"
                  className="absolute inset-y-0 right-0 z-20 w-[300px] max-w-[85vw] border-l border-kw-border bg-kw-surface shadow-xl flex flex-col overflow-y-auto p-3.5"
                >
                  <div className="flex items-center justify-between pb-2 mb-2 border-b border-kw-border-subtle">
                    <span className="text-[12px] font-semibold text-kw-text">
                      {activeTab === 'frame'
                        ? t('editor.tabs.frame', undefined, locale)
                        : t('editor.tabs.captions', undefined, locale)}
                    </span>
                    <IconButton
                      label={t('editor.layout.closeInspector', undefined, locale)}
                      onClick={() => setInspectorDrawerOpen(false)}
                      icon={<X className="h-4 w-4" aria-hidden="true" />}
                    />
                  </div>
                  {inspectorBody}
                </div>
              )
            )}
          </div>

          {/* Bottom Resizable Timeline */}
          <div className="shrink-0">
            <EditorTimeline
              locale={locale}
              sourceDurationMs={media.duration_ms}
              handleBeforeMs={media.handle_before_ms}
              handleAfterMs={media.handle_after_ms}
              inMs={currentTrim.inMs}
              outMs={currentTrim.outMs}
              playheadMs={playheadMs}
              maxClipSeconds={media.max_clip_seconds}
              filmstripFrames={filmstripFrames}
              filmstripStatus={filmstripStatus}
              filmstripProgress={filmstripProgress}
              zoom={timelineZoom}
              onZoomChange={setTimelineZoom}
              heightPx={timelineHeightPx}
              onHeightChange={handleTimelineHeightChange}
              onSeek={seekToMs}
              onDragTrim={(nextIn, nextOut, coalesceKey) =>
                dispatchCommand({
                  type: 'setTrim',
                  inMs: nextIn,
                  outMs: nextOut,
                  coalesceKey,
                })
              }
              onSetInAtPlayhead={() =>
                dispatchCommand({
                  type: 'setTrim',
                  inMs: playheadMs,
                  outMs: Math.max(playheadMs + 1, currentTrim.outMs),
                })
              }
              onSetOutAtPlayhead={() =>
                dispatchCommand({
                  type: 'setTrim',
                  inMs: Math.min(currentTrim.inMs, playheadMs - 1),
                  outMs: playheadMs,
                })
              }
              onNudgeFrame={(edge, deltaFrames) =>
                dispatchCommand({
                  type: edge === 'in' ? 'nudgeIn' : 'nudgeOut',
                  deltaFrames,
                  coalesceKey: `btn-${edge}-frame`,
                })
              }
              onNudgeSecond={(edge, deltaSeconds) =>
                dispatchCommand({
                  type: edge === 'in' ? 'nudgeIn' : 'nudgeOut',
                  deltaMs: deltaSeconds * 1000,
                  coalesceKey: `btn-${edge}-sec`,
                })
              }
              onCancelFilmstrip={() => {
                setFilmstripStatus('cancelled');
                void Promise.resolve(commands.cancelProjectThumbnails(project.id)).catch(
                  () => undefined
                );
              }}
              onRetryFilmstrip={() => void startFilmstrip()}
              editingDisabled={isExportActive}
            />
          </div>
        </>
      )}
    </section>
  );
}
