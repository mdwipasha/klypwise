import type { Composition } from '@klypwise/shared';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CommandRegistryProvider,
  detectShortcutConflicts,
  RegisteredCommand,
  useCommandRegistry,
} from '../commands';
import { EditorCaptionPanel } from '../components/EditorCaptionPanel';
import { EditorTimeline } from '../components/EditorTimeline';
import { EditorView } from '../components/EditorView';
import { ExportPanel } from '../components/ExportPanel';
import { defaultCropRect } from '../editor/cropMath';
import { commands, JobRecord, ProjectMediaInfo, ProjectRecord } from '../ipc/bindings';

vi.mock('@tauri-apps/api/core', async () => {
  const actual =
    await vi.importActual<typeof import('@tauri-apps/api/core')>('@tauri-apps/api/core');
  return {
    ...actual,
    convertFileSrc: vi.fn(
      (filePath: string) => `http://asset.localhost/${encodeURIComponent(filePath)}`
    ),
  };
});

vi.mock('../ipc/bindings', async () => {
  const actual = await vi.importActual<typeof import('../ipc/bindings')>('../ipc/bindings');
  return {
    ...actual,
    events: {
      ...actual.events,
      thumbnailProgressEvent: { listen: vi.fn().mockResolvedValue(() => undefined) },
      jobEventPayload: { listen: vi.fn().mockResolvedValue(() => undefined) },
    },
    commands: {
      ...actual.commands,
      getProjectMedia: vi.fn(),
      getProjectTranscript: vi.fn().mockResolvedValue({ status: 'ok', data: null }),
      saveComposition: vi.fn(),
      generateProjectThumbnails: vi.fn().mockResolvedValue({
        status: 'ok',
        data: { frame_rel_paths: [], total_bytes: 0 },
      }),
      cancelProjectThumbnails: vi.fn().mockResolvedValue({ status: 'ok', data: true }),
      recordWebviewError: vi.fn().mockResolvedValue({ status: 'ok', data: true }),
      startGenerateJob: vi.fn(),
      estimateCaptionsEta: vi.fn().mockResolvedValue({
        status: 'ok',
        data: {
          clipAudioSeconds: 15,
          modelId: 'small-q5_1',
          seconds: 22,
          lowSeconds: 15,
          highSeconds: 30,
          confidence: 'medium',
          source: 'prior_range',
          downgradeSuggested: true,
          suggestedLighterModel: 'base',
        },
      }),
      listExportJobs: vi.fn().mockResolvedValue({ status: 'ok', data: [] }),
      getExportOutputDir: vi
        .fn()
        .mockResolvedValue({ status: 'ok', data: 'C:\\Users\\Test\\Videos\\Klypwise' }),
      getSettingsOverview: vi.fn().mockResolvedValue({
        status: 'ok',
        data: {
          language: 'id',
          speech_state: {
            active: 'small-q5_1',
            default_recommended: 'small-q5_1',
            user_override: null,
            downgrade_suggested: false,
            downgrade_dismissed: false,
          },
          encoder_status: {
            chain_order: ['h264_nvenc', 'h264_qsv', 'h264_amf', 'h264_mf'],
            cached_encoder: 'h264_mf',
            cached_fingerprint: 'fp-1',
            current_fingerprint: 'fp-1',
            fingerprint_matches: true,
            is_windows_n_kn: false,
            fallback_history: [],
          },
          hardware: {},
          data_root_redacted: 'C:\\DataRoot\\Klypwise',
          is_default_data_root: true,
          is_onedrive: false,
          first_run_notice_accepted: true,
        },
      }),
      startExportJob: vi.fn(),
      retryExportJob: vi.fn(),
      cancelJob: vi.fn(),
      openExportFolder: vi.fn(),
      playExportedFile: vi.fn(),
    },
  };
});

function makeProject(): ProjectRecord {
  return {
    id: '33333333-3333-4333-8333-333333333333',
    title: 'M2.3 Redesign Test',
    channel: 'Klypwise QA',
    source_provider: 'youtube',
    source_video_id: 'aqz-KE-bpKQ',
    source_url: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
    duration_seconds: 120,
    live_status: 'not_live',
    preview_mode: 'embed',
    suggested_start_seconds: null,
    range_start_ms: 5_000,
    range_end_ms: 20_000,
    status: 'downloaded',
    composition_hash: 'hash-m23',
    created_at: 1_700_000_000,
    updated_at: 1_700_000_000,
  };
}

function makeComposition(overrides?: Partial<Composition['captions']>): Composition {
  return {
    schemaVersion: 1,
    id: '33333333-3333-4333-8333-333333333333',
    canvas: { width: 1080, height: 1920, fps: 30 },
    sources: [
      {
        id: 'src-1',
        provider: 'youtube',
        videoId: 'aqz-KE-bpKQ',
        path: 'cache/youtube/aqz-KE-bpKQ/src.mp4',
        absoluteStartMs: 0,
        durationMs: 30_000,
        width: 1920,
        height: 1080,
        fps: 30,
      },
    ],
    timeline: [{ id: 'seg-1', sourceId: 'src-1', inMs: 5_000, outMs: 20_000 }],
    layout: { mode: 'fill', crop: defaultCropRect(1920, 1080) },
    captions: {
      enabled: false,
      status: 'none',
      language: 'id',
      words: [],
      edits: [],
      style: {
        fontFamily: 'Montserrat',
        fontSizePct: 5,
        weight: 700,
        color: '#FFFFFF',
        outlineColor: '#000000',
        outlinePx: 3,
        highlightColor: '#A6E56D',
        shadow: true,
        positionAnchor: 'bottom',
        offsetYPct: 30,
        maxWordsPerLine: 4,
        maxLines: 2,
        uppercase: false,
        animation: 'word_highlight',
      },
      ...overrides,
    },
    overlays: [],
    audio: { gainDb: 0, normalize: { enabled: false, targetLufs: -14 } },
    template: null,
    export: { preset: 'standard', audioKbps: 160 },
  };
}

function makeMedia(comp = makeComposition()): ProjectMediaInfo {
  return {
    project_id: comp.id,
    source_rel_path: 'cache/youtube/aqz-KE-bpKQ/src.mp4',
    proxy_rel_path: null,
    playable_rel_path: 'cache/youtube/aqz-KE-bpKQ/src.mp4',
    using_proxy: false,
    media_missing: false,
    proxy_missing: false,
    width: 1920,
    height: 1080,
    fps: 30,
    fps_num: 30,
    fps_den: 1,
    duration_ms: 30_000,
    absolute_start_ms: 0,
    handle_before_ms: 2_000,
    handle_after_ms: 2_000,
    max_clip_seconds: 60,
    composition_json: JSON.stringify(comp),
    composition_hash: 'hash-m23',
  };
}

const origMatchMedia = window.matchMedia;

function mockViewportMinWidth(matchesDesktop: boolean) {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: query.includes('1100px') ? matchesDesktop : false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
}

function RegistryInspector({ onCapture }: { onCapture: (cmds: RegisteredCommand[]) => void }) {
  const ctx = useCommandRegistry();
  if (ctx) onCapture(ctx.commands);
  return null;
}

describe('M2.3 Editor redesign coverage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockViewportMinWidth(true);
    vi.mocked(commands.getProjectMedia).mockResolvedValue({
      status: 'ok',
      data: makeMedia(),
    });
    vi.mocked(commands.saveComposition).mockResolvedValue({
      status: 'ok',
      data: {
        project: makeProject(),
        composition_hash: 'hash-saved',
        composition_json: JSON.stringify(makeComposition()),
      },
    });
  });

  afterEach(() => {
    window.matchMedia = origMatchMedia;
  });

  it('Bingkai inspector shows disabled Split/Blur-fit, numeric zoom, overview, and quality warning', async () => {
    render(
      <EditorView
        locale="id"
        project={makeProject()}
        workspaceRoot="C:\\Users\\test\\AppData\\Local\\Klypwise"
        onBackHome={vi.fn()}
        onChangeRange={vi.fn()}
        onOpenDiagnostics={vi.fn()}
        onProjectUpdated={vi.fn()}
      />
    );

    await waitFor(() => expect(screen.getByTestId('editor-inspector')).toBeInTheDocument());
    expect(screen.getByTestId('layout-option-fill')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('layout-option-split')).toBeDisabled();
    expect(screen.getByTestId('layout-option-blur-fit')).toBeDisabled();
    expect(screen.getByTestId('editor-overview-container')).toBeInTheDocument();
    expect(screen.getByTestId('crop-quality-badge')).toHaveTextContent('baik');

    // Zoom past 2.5x threshold via numeric input -> quality updates to buram
    const zoomInput = screen.getByTestId('crop-zoom-input');
    fireEvent.change(zoomInput, { target: { value: '2.0' } });
    await waitFor(() => {
      expect(screen.getByTestId('crop-quality-badge')).toHaveTextContent('buram');
    });
  });

  it('registers all editor palette commands with zero shortcut conflicts', async () => {
    let captured: RegisteredCommand[] = [];
    render(
      <CommandRegistryProvider activeScopes={['global', 'editor']}>
        <RegistryInspector
          onCapture={(cmds) => {
            captured = cmds;
          }}
        />
        <EditorView
          locale="id"
          project={makeProject()}
          workspaceRoot="C:\\Users\\test\\AppData\\Local\\Klypwise"
          onBackHome={vi.fn()}
          onChangeRange={vi.fn()}
          onOpenDiagnostics={vi.fn()}
          onProjectUpdated={vi.fn()}
        />
      </CommandRegistryProvider>
    );

    await waitFor(() => expect(captured.length).toBeGreaterThanOrEqual(15));
    const ids = new Set(captured.map((c) => c.id));
    for (const requiredId of [
      'editor.undo',
      'editor.redo',
      'editor.playPause',
      'editor.stepBack',
      'editor.stepForward',
      'editor.setIn',
      'editor.setOut',
      'editor.jumpIn',
      'editor.jumpOut',
      'editor.toggleLoop',
      'editor.toggleCaptions',
      'editor.generateCaptions',
      'editor.export',
      'editor.timelineZoomIn',
      'editor.timelineZoomOut',
      'editor.timelineFitSelection',
    ]) {
      expect(ids.has(requiredId), `missing command ${requiredId}`).toBe(true);
    }

    expect(detectShortcutConflicts(captured)).toEqual([]);
  });

  it('uses single-mount inspector drawer below 1100px (1024×640 safe layout)', async () => {
    const user = userEvent.setup();
    mockViewportMinWidth(false);

    render(
      <EditorView
        locale="id"
        project={makeProject()}
        workspaceRoot="C:\\Users\\test\\AppData\\Local\\Klypwise"
        onBackHome={vi.fn()}
        onChangeRange={vi.fn()}
        onOpenDiagnostics={vi.fn()}
        onProjectUpdated={vi.fn()}
      />
    );

    await waitFor(() => expect(screen.getByTestId('btn-inspector-toggle')).toBeInTheDocument());
    expect(screen.queryByTestId('editor-inspector')).not.toBeInTheDocument();
    expect(screen.queryByTestId('editor-inspector-drawer')).not.toBeInTheDocument();

    await user.click(screen.getByTestId('btn-inspector-toggle'));
    expect(screen.getByTestId('editor-inspector-drawer')).toBeInTheDocument();
    expect(screen.getAllByTestId('crop-zoom-slider')).toHaveLength(1);
  });

  it('virtualizes large caption word lists (>25 cues) and dismisses lighter-model banner', async () => {
    const user = userEvent.setup();
    // 240 words with maxWordsPerLine=4 and maxLines=2 produces 30 cues (> 25 virtualization threshold)
    const words = Array.from({ length: 240 }, (_, i) => ({
      id: `w-${i}`,
      t0: i * 1000,
      t1: i * 1000 + 800,
      text: `kata${i}`,
      timingSource: 'dtw' as const,
    }));
    const comp = makeComposition({ enabled: true, status: 'ready', words });

    render(
      <EditorCaptionPanel
        locale="id"
        composition={comp}
        playheadOutputMs={0}
        etaPreview={{
          clipAudioSeconds: 120,
          modelId: 'small-q5_1',
          seconds: 90,
          lowSeconds: 70,
          highSeconds: 120,
          confidence: 'medium',
          source: 'prior_range',
          downgradeSuggested: true,
          suggestedLighterModel: 'base',
        }}
        captionJob={null}
        captionLiveEvent={null}
        captionBusyError={null}
        accuratePreviewLoading={false}
        accuratePreviewOutcome={null}
        accuratePreviewUrl={null}
        accuratePreviewError={null}
        editingDisabled={false}
        onDispatch={vi.fn()}
        onGenerateCaptions={vi.fn(async () => undefined)}
        onCancelCaptions={vi.fn(async () => undefined)}
        onSeekToOutputMs={vi.fn()}
        onRunAccuratePreview={vi.fn(async () => undefined)}
        onCloseAccuratePreview={vi.fn()}
        onOpenDiagnostics={vi.fn()}
      />
    );

    // Virtualization keeps rendered inputs strictly smaller than all 240 words
    const list = screen.getByTestId('captions-word-list');
    const renderedInputs = list.querySelectorAll('input[type="text"]');
    expect(renderedInputs.length).toBeGreaterThan(0);
    expect(renderedInputs.length).toBeLessThan(240);

    // Lighter model info banner can be dismissed
    expect(screen.getByTestId('captions-slow-model-hint')).toBeInTheDocument();
    await user.click(screen.getByTestId('captions-slow-model-hint').querySelector('button')!);
    expect(screen.queryByTestId('captions-slow-model-hint')).not.toBeInTheDocument();
  });

  it('supports EditorTimeline zoom, Pas pilihan, slider keyboard nudge, and aria-valuetext', async () => {
    const user = userEvent.setup();
    const onZoomChange = vi.fn();
    const onNudgeFrame = vi.fn();
    const onNudgeSecond = vi.fn();

    render(
      <EditorTimeline
        locale="id"
        sourceDurationMs={60_000}
        handleBeforeMs={2_000}
        handleAfterMs={2_000}
        inMs={10_000}
        outMs={20_000}
        playheadMs={12_000}
        maxClipSeconds={60}
        filmstripFrames={[]}
        filmstripStatus="idle"
        filmstripProgress={null}
        zoom={1}
        onZoomChange={onZoomChange}
        onSeek={vi.fn()}
        onDragTrim={vi.fn()}
        onSetInAtPlayhead={vi.fn()}
        onSetOutAtPlayhead={vi.fn()}
        onNudgeFrame={onNudgeFrame}
        onNudgeSecond={onNudgeSecond}
        onCancelFilmstrip={vi.fn()}
        onRetryFilmstrip={vi.fn()}
      />
    );

    const handleIn = screen.getByTestId('timeline-handle-in');
    expect(handleIn).toHaveAttribute('role', 'slider');
    expect(handleIn).toHaveAttribute('aria-valuetext', '00:10.000');

    fireEvent.keyDown(handleIn, { key: 'ArrowRight' });
    expect(onNudgeFrame).toHaveBeenCalledWith('in', 1);

    fireEvent.keyDown(handleIn, { key: 'ArrowLeft', shiftKey: true });
    expect(onNudgeSecond).toHaveBeenCalledWith('in', -1);

    await user.click(screen.getByTestId('timeline-zoom-in'));
    expect(onZoomChange).toHaveBeenCalledWith(1.25);

    await user.click(screen.getByTestId('timeline-fit-selection'));
    expect(onZoomChange).toHaveBeenCalled();
  });

  it('ExportPanel confirm dialog shows campaign rule placeholder and success calls onViewInClips', async () => {
    const user = userEvent.setup();
    const onViewInClips = vi.fn();
    const { rerender } = render(
      <ExportPanel
        locale="id"
        mode="confirm"
        job={null}
        liveEvent={null}
        outputDir="C:\\Users\\Test\\Videos\\Klypwise"
        clipDurationMs={15_000}
        onStartExport={vi.fn(async () => undefined)}
        onCancelExport={vi.fn(async () => undefined)}
        onRetryExport={vi.fn(async () => undefined)}
        onOpenFolder={vi.fn(async () => undefined)}
        onPlayFile={vi.fn(async () => undefined)}
        onExportAgain={vi.fn()}
        onViewInClips={onViewInClips}
        onDismiss={vi.fn()}
        onOpenDiagnostics={vi.fn()}
        exportHistory={[]}
      />
    );

    expect(screen.getByTestId('export-checklist-placeholder')).toHaveTextContent(
      'Aturan campaign: belum ada template'
    );

    const job: JobRecord = {
      id: 'exp-1',
      project_id: makeProject().id,
      kind: 'export',
      status: 'succeeded',
      stage: 'finalize',
      progress_json: JSON.stringify({
        jobId: 'exp-1',
        projectId: makeProject().id,
        kind: 'export',
        state: 'succeeded',
        stage: {
          id: 'finalize',
          index: 2,
          count: 3,
          labelKey: 'editor.export.stageFinalize',
          labelArgs: null,
        },
        stageProgress: { done: 1, total: 1, unit: 'items' },
        overall: { percent: 100 },
        rate: null,
        eta: null,
        detail: {
          outputPath: 'C:\\Users\\Test\\Videos\\Klypwise\\clip.mp4',
          fileSizeBytes: '1234567',
          durationMs: '15000',
          outputWidth: '1080',
          outputHeight: '1920',
          outputFps: '30',
        },
        error: null,
        ts: Date.now(),
      }),
      error_code: null,
      error_detail: null,
      idempotency_key: 'exp-key-1',
      attempt: 1,
      created_at: 1,
      started_at: 1,
      finished_at: 2,
    };

    rerender(
      <ExportPanel
        locale="id"
        mode="succeeded"
        job={job}
        liveEvent={null}
        outputDir="C:\\Users\\Test\\Videos\\Klypwise"
        onStartExport={vi.fn(async () => undefined)}
        onCancelExport={vi.fn(async () => undefined)}
        onRetryExport={vi.fn(async () => undefined)}
        onOpenFolder={vi.fn(async () => undefined)}
        onPlayFile={vi.fn(async () => undefined)}
        onExportAgain={vi.fn()}
        onViewInClips={onViewInClips}
        onDismiss={vi.fn()}
        onOpenDiagnostics={vi.fn()}
        exportHistory={[job]}
      />
    );

    await user.click(screen.getByTestId('btn-view-in-clips'));
    expect(onViewInClips).toHaveBeenCalledTimes(1);
  });
});
