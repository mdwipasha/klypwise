import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CommandPalette, CommandRegistryProvider, useCommandRegistry } from '../commands';

function PaletteOpener() {
  const ctx = useCommandRegistry();
  return (
    <CommandPalette open={true} onClose={vi.fn()} commands={ctx?.commands ?? []} locale="id" />
  );
}
import { RangePickerView } from '../components/RangePickerView';
import { commands, JobRecord, PreviewConfigResponse, ProjectRecord } from '../ipc/bindings';
import {
  BridgeSession,
  extrapolatePlaybackTime,
  HostOutboundCommand,
  isAdDurationMismatch,
} from '../utils/bridgeClient';
import { formatDownloadEstimateSummary } from '../utils/etaFormat';
import {
  buildAllowedYouTubeWatchUrl,
  estimateDownloadSeconds,
  parseTimecode,
  validateClipRange,
} from '../utils/timecode';

vi.mock('../ipc/bindings', async () => {
  const actual = await vi.importActual<typeof import('../ipc/bindings')>('../ipc/bindings');
  return {
    ...actual,
    commands: {
      ...actual.commands,
      updateProjectRange: vi.fn(),
      openVideoInBrowser: vi.fn().mockResolvedValue({
        status: 'ok',
        data: 'https://www.youtube.com/watch?v=9s6imDGjy08&t=120s',
      }),
      recordPreviewEvent: vi.fn().mockResolvedValue({
        status: 'ok',
        data: { embed_disabled_count: 0, fallback_count: 0, config_error_count: 0 },
      }),
    },
  };
});

function buildProject(overrides?: Partial<ProjectRecord>): ProjectRecord {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    title: 'Podcast Livestream 3 Jam',
    channel: 'Channel Mantap',
    source_provider: 'youtube',
    source_video_id: '9s6imDGjy08',
    source_url: 'https://www.youtube.com/watch?v=9s6imDGjy08',
    duration_seconds: 13_668,
    live_status: 'was_live',
    preview_mode: 'embed',
    suggested_start_seconds: 90,
    range_start_ms: null,
    range_end_ms: null,
    status: 'probed',
    composition_hash: null,
    created_at: 1_700_000_000,
    updated_at: 1_700_000_000,
    ...overrides,
  };
}

function buildPreviewConfig(overrides?: Partial<PreviewConfigResponse>): PreviewConfigResponse {
  return {
    bridge_url: 'https://clipper-bridge.vercel.app',
    bridge_protocol_version: 1,
    control_video_id: 'aqz-KE-bpKQ',
    ready_timeout_ms: 6000,
    max_range_seconds: 300,
    download_prior_rt_factor: 1.66,
    download_prior_startup_seconds: 10,
    can_force_timecode_only: false,
    ...overrides,
  };
}

describe('Timecode parsing, validation & download estimate helpers', () => {
  it('parses table-driven timecode formats cleanly and rejects invalid/negative/overflow', () => {
    const cases: Array<[string, number | null]> = [
      ['1:02:03', 3723],
      ['62:03', 3723],
      ['3723', 3723],
      ['1:02:03.5', 3723.5],
      ['0', 0],
      ['00:05:30', 330],
      ['abc', null],
      ['-5', null],
      ['-00:10', null],
      ['01:70:00', null],
      ['01:02:65', null],
      ['1:2:3:4', null],
      ['999999', null],
      ['', null],
    ];
    for (const [raw, expected] of cases) {
      expect(parseTimecode(raw), `parseTimecode(${raw})`).toBe(expected);
    }
  });

  it('validates clip range bounds and estimates download seconds including handles', () => {
    expect(
      validateClipRange({
        startSeconds: 10,
        endSeconds: 130,
        videoDurationSeconds: 600,
        maxRangeSeconds: 300,
      })
    ).toEqual({
      valid: true,
      startSeconds: 10,
      endSeconds: 130,
      durationSeconds: 120,
    });

    expect(
      validateClipRange({
        startSeconds: 100,
        endSeconds: 90,
        videoDurationSeconds: 600,
        maxRangeSeconds: 300,
      })
    ).toMatchObject({ valid: false, code: 'E_RANGE_INVALID' });

    expect(
      validateClipRange({
        startSeconds: 0,
        endSeconds: 301,
        videoDurationSeconds: 600,
        maxRangeSeconds: 300,
      })
    ).toMatchObject({ valid: false, code: 'E_RANGE_TOO_LONG' });

    expect(estimateDownloadSeconds(120, 1.66, 10)).toBeCloseTo(88.31, 1);
    expect(formatDownloadEstimateSummary(88.31, 'id')).toBe(
      'Perkiraan unduh: sekitar 1 mnt 30 dtk (1 mnt 15 dtk–2 mnt)'
    );
  });

  it('formats download estimates with handles and §5 rounding across 10s to 10m', () => {
    const cases: Array<[number, string]> = [
      [10, 'Perkiraan unduh: sekitar 20 dtk (20–30 dtk)'],
      [60, 'Perkiraan unduh: sekitar 50 dtk (45 dtk–1 mnt 15 dtk)'],
      [180, 'Perkiraan unduh: sekitar 2 mnt (1 mnt 45 dtk–2 mnt 45 dtk)'],
      [300, 'Perkiraan unduh: sekitar 3 mnt 15 dtk (2 mnt 45 dtk–4 mnt 15 dtk)'],
      [600, 'Perkiraan unduh: sekitar 6 mnt 15 dtk (5 mnt 15 dtk–8 mnt 15 dtk)'],
    ];
    for (const [rangeSec, expected] of cases) {
      const est = estimateDownloadSeconds(rangeSec, 1.66, 10);
      expect(formatDownloadEstimateSummary(est, 'id'), `range=${rangeSec}s`).toBe(expected);
    }
  });

  it('extrapolates playback time smoothly and checks ad mismatch tolerance (>2s)', () => {
    expect(
      extrapolatePlaybackTime({
        lastCurrentSeconds: 100,
        lastTimestampMs: 1000,
        rate: 1.5,
        nowMs: 1500,
        isPlaying: true,
        durationSeconds: 500,
      })
    ).toBeCloseTo(100.75, 2);

    expect(isAdDurationMismatch(15, 600)).toBe(true);
    expect(isAdDurationMismatch(601.5, 600)).toBe(false);
  });

  it('builds strictly validated external YouTube watch URLs', () => {
    expect(buildAllowedYouTubeWatchUrl('9s6imDGjy08', 125.9)).toBe(
      'https://www.youtube.com/watch?v=9s6imDGjy08&t=125'
    );
    expect(() => buildAllowedYouTubeWatchUrl('bad')).toThrow();
  });
});

describe('BridgeSession protocol v1', () => {
  it('completes nonce handshake and emits E_PREVIEW_CONFIG on YT error 153', () => {
    vi.useFakeTimers();
    const sent: HostOutboundCommand[] = [];
    const onFallback = vi.fn();
    const fakeSrc = {};
    const session = new BridgeSession({
      targetOrigin: 'https://clipper-bridge.vercel.app',
      expectedProtocolVersion: 1,
      readyTimeoutMs: 6000,
      videoId: '9s6imDGjy08',
      probeDurationSeconds: 600,
      controlVideoId: 'aqz-KE-bpKQ',
      nonce: 'abc123',
      postToIframe: (cmd) => sent.push(cmd),
      getIframeSource: () => fakeSrc,
      onFallback,
    });

    session.startHandshake();
    session.handleMessageEvent(
      new MessageEvent('message', {
        origin: 'https://clipper-bridge.vercel.app',
        source: fakeSrc as MessageEventSource,
        data: { type: 'ready', v: 1, nonce: 'abc123' },
      })
    );
    session.handleMessageEvent(
      new MessageEvent('message', {
        origin: 'https://clipper-bridge.vercel.app',
        source: fakeSrc as MessageEventSource,
        data: { type: 'error', code: 153 },
      })
    );

    expect(onFallback).toHaveBeenCalledWith(
      expect.objectContaining({
        reason: 'config_error_153',
        errorCode: 'E_PREVIEW_CONFIG',
        counterKind: 'config_error',
      })
    );

    session.dispose();
    vi.useRealTimers();
  });
});

describe('RangePickerView UI (M2.2 dual bars, shortcuts, palette, fallback, persistence)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  function setupBridgeMessageResponder(
    project: ProjectRecord,
    config: PreviewConfigResponse,
    opts?: {
      onStartGenerate?: (projectId: string) => Promise<JobRecord | null>;
      onNavigateDownloading?: (proj: ProjectRecord, job: JobRecord) => void;
      withRegistry?: boolean;
    }
  ) {
    const sentCommands: HostOutboundCommand[] = [];
    const origin = new URL(config.bridge_url).origin;
    let lastNonce = '';
    let fakeIframeWindow: Record<string, unknown> | null = null;

    const tree = (
      <RangePickerView
        locale="id"
        project={project}
        previewConfig={config}
        onBackHome={vi.fn()}
        onOpenDiagnostics={vi.fn()}
        onProjectUpdated={vi.fn()}
        onStartGenerate={opts?.onStartGenerate}
        onNavigateDownloading={opts?.onNavigateDownloading}
      />
    );

    const mountResult = render(
      opts?.withRegistry ? (
        <CommandRegistryProvider activeScopes={['global', 'range']}>
          {tree}
          <CommandPalette open={false} onClose={vi.fn()} commands={[]} locale="id" />
        </CommandRegistryProvider>
      ) : (
        tree
      )
    );

    const iframe = screen.queryByTitle('Pemutar pratinjau YouTube') as HTMLIFrameElement | null;
    if (iframe) {
      fakeIframeWindow = {
        postMessage: vi.fn((cmd: HostOutboundCommand, targetOrigin: string) => {
          expect(targetOrigin).toBe(origin);
          sentCommands.push(cmd);
          if (cmd.type === 'hello') {
            lastNonce = cmd.nonce;
          }
        }),
      };
      Object.defineProperty(iframe, 'contentWindow', {
        configurable: true,
        value: fakeIframeWindow,
      });
    }

    const sendFromBridge = (payload: Record<string, unknown>) => {
      act(() => {
        window.dispatchEvent(
          new MessageEvent('message', {
            origin,
            source: fakeIframeWindow as unknown as MessageEventSource,
            data: payload,
          })
        );
      });
    };

    return {
      ...mountResult,
      sentCommands,
      sendFromBridge,
      completeHandshake: () => {
        if (iframe) {
          act(() => {
            iframe.dispatchEvent(new Event('load'));
          });
        }
        expect(lastNonce).not.toBe('');
        sendFromBridge({ type: 'ready', v: 1, nonce: lastNonce });
        sendFromBridge({ type: 'state', state: 'ready' });
      },
    };
  }

  it('shows loading skeleton, supports set/nudge/loop/shortcuts (I/O/[/]/Shift/Space/L), and persists range', async () => {
    const user = userEvent.setup();
    const proj = buildProject();
    const cfg = buildPreviewConfig();
    const onNavigateDownloading = vi.fn();
    const fakeJob = {
      id: 'job-start-1',
      project_id: proj.id,
      kind: 'generate',
      status: 'queued',
      stage: 'probe',
      progress_json: null,
      error_code: null,
      error_detail: null,
      idempotency_key: 'k'.repeat(64),
      attempt: 1,
      created_at: 1_700_000_000,
      started_at: null,
      finished_at: null,
    };
    const onStartGenerate = vi.fn().mockResolvedValue(fakeJob);
    vi.mocked(commands.updateProjectRange).mockResolvedValue({
      status: 'ok',
      data: { ...proj, range_start_ms: 114_000, range_end_ms: 155_000, status: 'ranged' },
    });

    const { sentCommands, sendFromBridge, completeHandshake } = setupBridgeMessageResponder(
      proj,
      cfg,
      {
        withRegistry: true,
        onStartGenerate: onStartGenerate as never,
        onNavigateDownloading,
      }
    );

    const frameBox = screen.getByTestId('bridge-player-frame-container');
    expect(frameBox.className).toContain('aspect-video');
    expect(frameBox.querySelectorAll('button')).toHaveLength(0);
    expect(screen.getByTestId('bridge-player-loading-skeleton')).toBeInTheDocument();

    completeHandshake();
    await waitFor(() => {
      expect(screen.queryByTestId('bridge-player-loading-skeleton')).not.toBeInTheDocument();
    });

    sendFromBridge({ type: 'state', state: 'paused' });
    sendFromBridge({ type: 'time', current: 120, duration: 13_668, rate: 1, ts: Date.now() });

    await waitFor(() => {
      expect(screen.getByTestId('range-set-start-btn')).toBeEnabled();
    });

    // Shortcut I = set start at 120s
    fireEvent.keyDown(window, { key: 'i' });
    expect((screen.getByTestId('range-start-input') as HTMLInputElement).value).toBe('00:02:00');

    // Shortcut [ = nudge start -1s, Shift+[ = -5s -> 114s
    fireEvent.keyDown(window, { key: '[', code: 'BracketLeft' });
    expect((screen.getByTestId('range-start-input') as HTMLInputElement).value).toBe('00:01:59');
    fireEvent.keyDown(window, { key: '{', code: 'BracketLeft', shiftKey: true });
    expect((screen.getByTestId('range-start-input') as HTMLInputElement).value).toBe('00:01:54');

    // Advance playhead to 155s and press O = set end
    sendFromBridge({ type: 'time', current: 155, duration: 13_668, rate: 1, ts: Date.now() });
    fireEvent.keyDown(window, { key: 'o' });
    expect((screen.getByTestId('range-end-input') as HTMLInputElement).value).toBe('00:02:35');
    expect(screen.getByTestId('range-duration-value')).toHaveTextContent('00:41');
    expect(screen.getByTestId('download-estimate-text')).toHaveTextContent(/sekitar/);

    // Shortcut L = loop range
    fireEvent.keyDown(window, { key: 'l' });
    expect(sentCommands.some((c) => c.type === 'seek' && c.seconds === 114)).toBe(true);
    expect(sentCommands.some((c) => c.type === 'play')).toBe(true);

    // Clicking Lanjut ke unduh saves range and navigates to DownloadProgressView
    await user.click(screen.getByTestId('next-download-button'));
    await waitFor(() => {
      expect(commands.updateProjectRange).toHaveBeenCalledWith(proj.id, 114_000, 155_000);
      expect(onStartGenerate).toHaveBeenCalledWith(proj.id);
      expect(onNavigateDownloading).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'ranged' }),
        fakeJob
      );
    });
  });

  it('supports dual overview + zoomed detail bar with presets, pointer capture, click-to-seek, clamping, and slider keys', async () => {
    const user = userEvent.setup();
    const longVod = buildProject({
      duration_seconds: 14_400, // 4 hours
      range_start_ms: 5_400_000, // 01:30:00
      range_end_ms: 5_460_000, // 01:31:00
      status: 'ranged',
    });

    const { sentCommands, completeHandshake } = setupBridgeMessageResponder(
      longVod,
      buildPreviewConfig()
    );
    completeHandshake();

    expect(screen.getByTestId('range-detail-section')).toBeInTheDocument();
    const detailBar = screen.getByTestId('range-detail-bar');
    const overviewBar = screen.getByTestId('range-timeline-bar');

    // Mock bounding boxes for deterministic pointer math
    vi.spyOn(overviewBar, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      width: 1000,
      height: 48,
      right: 1000,
      bottom: 48,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
    vi.spyOn(detailBar, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      width: 1000,
      height: 40,
      right: 1000,
      bottom: 40,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });

    // Click-to-seek on overview at 25% (3600s = 01:00:00)
    fireEvent.click(overviewBar, { clientX: 250 });
    expect(sentCommands.some((c) => c.type === 'seek' && Math.abs(c.seconds - 3600) < 0.2)).toBe(
      true
    );

    // Keyboard slider on detail handle: ArrowRight = +1s, Shift+ArrowLeft = -5s
    const detailStart = screen.getByTestId('range-detail-bar-handle-start');
    expect(detailStart).toHaveAttribute('role', 'slider');
    expect(detailStart).toHaveAttribute('aria-valuetext', '01:30:00');
    fireEvent.keyDown(detailStart, { key: 'ArrowRight' });
    expect(detailStart).toHaveAttribute('aria-valuetext', '01:30:01');
    fireEvent.keyDown(detailStart, { key: 'ArrowLeft', shiftKey: true });
    expect(detailStart).toHaveAttribute('aria-valuetext', '01:29:56');

    // Switch detail window preset to 15 mnt and toggle auto-follow off
    await user.click(screen.getByRole('tab', { name: '15 mnt' }));
    await user.click(screen.getByRole('switch', { name: 'Ikuti pilihan' }));

    // Drag start handle on detail bar with pointer capture, clamping strictly <= end - 0.1
    const makePointerEv = (type: string, clientX: number) => {
      const ev = new Event(type, { bubbles: true, cancelable: true });
      Object.defineProperty(ev, 'clientX', { value: clientX });
      Object.defineProperty(ev, 'pointerId', { value: 1 });
      return ev;
    };
    act(() => {
      detailStart.dispatchEvent(makePointerEv('pointerdown', 990));
      detailStart.dispatchEvent(makePointerEv('pointermove', 990));
      detailStart.dispatchEvent(makePointerEv('pointerup', 990));
    });
    expect((screen.getByTestId('range-start-input') as HTMLInputElement).value).toBe('01:30:59.9');
  });

  it('switches to calm timecode-only on 6s timeout (with Retry) vs owner-restricted 150 (no Retry)', async () => {
    vi.useFakeTimers();
    const proj = buildProject({ suggested_start_seconds: 120 });
    const cfg = buildPreviewConfig({ ready_timeout_ms: 6000 });

    const r1 = render(
      <RangePickerView
        locale="id"
        project={proj}
        previewConfig={cfg}
        onBackHome={vi.fn()}
        onOpenDiagnostics={vi.fn()}
        onProjectUpdated={vi.fn()}
      />
    );

    act(() => {
      vi.advanceTimersByTime(6100);
    });
    vi.useRealTimers();

    const user = userEvent.setup();
    const fallbackPanel = await screen.findByTestId('timecode-only-panel');
    expect(fallbackPanel).toHaveTextContent('Pratinjau tidak tersedia untuk video ini');
    expect(screen.getByRole('button', { name: 'Coba lagi' })).toBeInTheDocument();
    expect(screen.queryByTestId('preview-error-banner')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Buka video di browser' }));
    expect(commands.openVideoInBrowser).toHaveBeenCalledWith(proj.id, 120);
    r1.unmount();

    // Owner-restricted 150 -> control video probe, calm notice, NO Retry button, NO E_PREVIEW_CONFIG banner
    const r2 = setupBridgeMessageResponder(proj, cfg);
    r2.completeHandshake();
    r2.sendFromBridge({ type: 'error', code: 150 });
    expect(r2.sentCommands.some((c) => c.type === 'load' && c.videoId === 'aqz-KE-bpKQ')).toBe(
      true
    );
    r2.sendFromBridge({ type: 'state', state: 'ready' });
    await waitFor(() => {
      expect(screen.getByTestId('timecode-only-panel')).toHaveTextContent(
        'Pemilik video membatasi pemutaran embed'
      );
    });
    expect(screen.queryByRole('button', { name: 'Coba lagi' })).not.toBeInTheDocument();
    expect(screen.queryByTestId('preview-error-banner')).not.toBeInTheDocument();
    expect(commands.recordPreviewEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        fallback_reason: 'embed_disabled',
        counter_kind: 'embed_disabled',
        record_error_code: null,
      })
    );
    r2.unmount();

    // YouTube 153 => E_PREVIEW_CONFIG Banner + config_error counter
    const r3 = setupBridgeMessageResponder(proj, cfg);
    r3.completeHandshake();
    r3.sendFromBridge({ type: 'error', code: 153 });
    const errBanner = await screen.findByTestId('preview-error-banner');
    expect(errBanner).toHaveTextContent('E_PREVIEW_CONFIG');
    expect(commands.recordPreviewEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        fallback_reason: 'config_error_153',
        counter_kind: 'config_error',
        record_error_code: 'E_PREVIEW_CONFIG',
      })
    );
  });

  it('restores saved range boundaries on reopen and seeds initial range from suggested_start_seconds', () => {
    const reopened = buildProject({
      status: 'ranged',
      range_start_ms: 400_000,
      range_end_ms: 525_000,
    });
    const r1 = render(
      <RangePickerView
        locale="id"
        project={reopened}
        previewConfig={buildPreviewConfig()}
        onBackHome={vi.fn()}
        onOpenDiagnostics={vi.fn()}
        onProjectUpdated={vi.fn()}
      />
    );
    expect((screen.getByTestId('range-start-input') as HTMLInputElement).value).toBe('00:06:40');
    expect((screen.getByTestId('range-end-input') as HTMLInputElement).value).toBe('00:08:45');
    r1.unmount();

    const seeded = buildProject({
      status: 'probed',
      range_start_ms: null,
      range_end_ms: null,
      suggested_start_seconds: 185,
    });
    render(
      <RangePickerView
        locale="id"
        project={seeded}
        previewConfig={buildPreviewConfig()}
        onBackHome={vi.fn()}
        onOpenDiagnostics={vi.fn()}
        onProjectUpdated={vi.fn()}
      />
    );
    expect((screen.getByTestId('range-start-input') as HTMLInputElement).value).toBe('00:03:05');
    expect((screen.getByTestId('range-end-input') as HTMLInputElement).value).toBe('00:04:05');
  });

  it('exposes range-scope commands in CommandPalette list (Ctrl K)', () => {
    const proj = buildProject();
    const cfg = buildPreviewConfig();
    const origin = new URL(cfg.bridge_url).origin;
    let lastNonce = '';
    const fakeIframeWindow = {
      postMessage: vi.fn((cmd: HostOutboundCommand) => {
        if (cmd.type === 'hello') lastNonce = cmd.nonce;
      }),
    };
    render(
      <CommandRegistryProvider activeScopes={['global', 'range']}>
        <RangePickerView
          locale="id"
          project={proj}
          previewConfig={cfg}
          onBackHome={vi.fn()}
          onOpenDiagnostics={vi.fn()}
          onProjectUpdated={vi.fn()}
        />
        <PaletteOpener />
      </CommandRegistryProvider>
    );
    const iframe = screen.getByTitle('Pemutar pratinjau YouTube') as HTMLIFrameElement;
    Object.defineProperty(iframe, 'contentWindow', {
      configurable: true,
      value: fakeIframeWindow,
    });
    act(() => {
      iframe.dispatchEvent(new Event('load'));
      window.dispatchEvent(
        new MessageEvent('message', {
          origin,
          source: fakeIframeWindow as unknown as MessageEventSource,
          data: { type: 'ready', v: 1, nonce: lastNonce },
        })
      );
      window.dispatchEvent(
        new MessageEvent('message', {
          origin,
          source: fakeIframeWindow as unknown as MessageEventSource,
          data: { type: 'state', state: 'ready' },
        })
      );
    });
    expect(screen.getByTestId('command-palette')).toHaveTextContent('Set mulai di sini');
    expect(screen.getByTestId('command-palette')).toHaveTextContent('Set akhir di sini');
    expect(screen.getByTestId('command-palette')).toHaveTextContent('Geser mulai −1 dtk');
    expect(screen.getByTestId('command-palette')).toHaveTextContent(
      'Putar / hentikan loop rentang'
    );
  });

  it('disables Set di sini during ads and shows calm max-range warning disabling Lanjut ke unduh', async () => {
    const user = userEvent.setup();
    const proj = buildProject({
      duration_seconds: 1200,
      range_start_ms: 0,
      range_end_ms: 60_000,
      status: 'ranged',
    });
    const { sendFromBridge, completeHandshake } = setupBridgeMessageResponder(
      proj,
      buildPreviewConfig({ max_range_seconds: 300 })
    );
    completeHandshake();

    sendFromBridge({ type: 'state', state: 'playing' });
    sendFromBridge({ type: 'time', current: 5, duration: 15, rate: 1, ts: Date.now() });

    expect(await screen.findByTestId('ad-notice-banner')).toHaveTextContent('Iklan sedang diputar');
    expect(screen.getByTestId('range-set-start-btn')).toBeDisabled();
    expect(screen.getByTestId('range-set-end-btn')).toBeDisabled();

    // Type end beyond 300s cap and commit -> calm warning, button disabled
    const endInput = screen.getByTestId('range-end-input');
    await user.clear(endInput);
    await user.type(endInput, '00:10:00{Enter}');
    const warn = await screen.findByTestId('range-validation-error');
    expect(warn).toHaveTextContent('Durasi melebihi batas maksimal');
    expect(warn.className).toContain('kw-warning');
    expect(screen.getByTestId('next-download-button')).toBeDisabled();
  });
});
