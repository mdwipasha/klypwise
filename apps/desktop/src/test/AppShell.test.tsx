import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { commands, SettingsOverview } from '../ipc/bindings';
import { SIDEBAR_COLLAPSED_STORAGE_KEY } from '../shell/routes';

vi.mock('@tauri-apps/plugin-dialog', () => ({
  open: vi.fn(),
  save: vi.fn(),
}));

vi.mock('../components/DevPanel', () => ({
  DevPanel: () => null,
}));

vi.mock('../ipc/bindings', async () => {
  const actual = await vi.importActual<typeof import('../ipc/bindings')>('../ipc/bindings');
  return {
    ...actual,
    events: {
      ...actual.events,
      probeProgressEvent: { listen: vi.fn().mockResolvedValue(() => undefined) },
      jobEventPayload: { listen: vi.fn().mockResolvedValue(() => undefined) },
      thumbnailProgressEvent: { listen: vi.fn().mockResolvedValue(() => undefined) },
      componentInstallProgressEvent: { listen: vi.fn().mockResolvedValue(() => undefined) },
    },
    commands: {
      ...actual.commands,
      getAppInfo: vi.fn(),
      getWorkspaceStatus: vi.fn(),
      getCrashRecoveryStatus: vi.fn(),
      getComponentsOverview: vi.fn(),
      getSettingsOverview: vi.fn(),
      getAboutInfo: vi.fn(),
      listRecentProjects: vi.fn().mockResolvedValue({ status: 'ok', data: [] }),
      listProjectsLibrary: vi.fn().mockResolvedValue({ status: 'ok', data: [] }),
      listExports: vi.fn().mockResolvedValue({
        status: 'ok',
        data: { items: [], next_cursor: null, total_count: 0, unseen_count: 0 },
      }),
      getExportsUnseenCount: vi.fn().mockResolvedValue({ status: 'ok', data: 0 }),
      markExportsSeen: vi.fn().mockResolvedValue({ status: 'ok', data: 0 }),
      backfillExportThumbnails: vi.fn().mockResolvedValue({ status: 'ok', data: 0 }),
      listJobs: vi.fn().mockResolvedValue({ status: 'ok', data: [] }),
      listErrorEvents: vi.fn().mockResolvedValue({ status: 'ok', data: [] }),
      generateDiagnosticsReport: vi.fn().mockResolvedValue({
        status: 'ok',
        data: {
          report_id: 'KW-1234-5678',
          ringkasan_bytes: 20,
          preview_text: '# Klypwise Report (KW-1234-5678)',
          preview_bytes: 31,
          preview_truncated: false,
          full_text: '# Klypwise Report (KW-1234-5678)',
          full_bytes: 31,
          full_truncated: false,
          error_count: 0,
        },
      }),
      getPreviewConfig: vi.fn().mockResolvedValue({
        bridge_url: 'https://clipper-bridge.vercel.app',
        bridge_protocol_version: 1,
        control_video_id: 'aqz-KE-bpKQ',
        ready_timeout_ms: 6000,
        max_range_seconds: 300,
        download_prior_rt_factor: 1.66,
        download_prior_startup_seconds: 10,
        can_force_timecode_only: false,
      }),
    },
  };
});

function makeSettings(): SettingsOverview {
  return {
    language: 'id',
    speech_state: {
      active_model: 'small-q5_1',
      recommended_model: 'small-q5_1',
      is_user_override: false,
      downgrade_suggested: false,
      suggested_lighter_model: null,
      consecutive_slow_runs: 0,
      options: [],
    },
    encoder_status: {
      cached_encoder: 'h264_mf',
      cached_fingerprint: 'fp123456',
      chain_order: ['h264_nvenc', 'h264_qsv', 'h264_amf', 'h264_mf'],
      current_fingerprint: 'fp123456',
      fingerprint_matches: true,
      is_windows_n_kn: false,
      fallback_history: [],
    },
    hardware: {
      cpu_model: 'Test CPU',
      physical_cores: 4,
      logical_cores: 8,
      ram_bytes: 16 * 1024 ** 3,
      windows_product: 'Windows 11',
      windows_display_version: '24H2',
      windows_build: '22631',
      is_windows_n_kn: false,
      webview2_version: '130.0',
      system_locale: 'id-ID',
      timezone: 'Asia/Jakarta',
      ac_power: true,
      power_plan: 'Balanced',
      gpus: [],
      fingerprint: 'fp123456',
    },
    data_root_redacted: '<LOCALAPPDATA>\\Klypwise-Dev',
    is_default_data_root: true,
    is_onedrive: false,
    first_run_notice_accepted: true,
  };
}

describe('M2.0 AppShell (Sidebar, persisted collapse, placeholders, Settings sections)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    const memoryStorage = new Map<string, string>();
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      value: {
        getItem: (k: string) => memoryStorage.get(k) ?? null,
        setItem: (k: string, v: string) => {
          memoryStorage.set(k, v);
        },
        removeItem: (k: string) => {
          memoryStorage.delete(k);
        },
        clear: () => {
          memoryStorage.clear();
        },
      },
    });
    vi.mocked(commands.getAppInfo).mockResolvedValue({
      name: 'Klypwise',
      version: '0.1.0-beta.1',
      platform: 'windows',
    });
    vi.mocked(commands.getCrashRecoveryStatus).mockResolvedValue({
      unclean_shutdown_detected: false,
      previous_started_at: null,
      crash_record: null,
      banner_dismissed: true,
    });
    vi.mocked(commands.getWorkspaceStatus).mockResolvedValue({
      is_initialized: true,
      root: 'C:\\Users\\test\\AppData\\Local\\Klypwise-Dev',
      error_code: null,
      error_message: null,
      configured_root_unreachable: false,
      unreachable_root_redacted: null,
    });
    vi.mocked(commands.getSettingsOverview).mockResolvedValue({
      status: 'ok',
      data: makeSettings(),
    });
    vi.mocked(commands.getComponentsOverview).mockResolvedValue({
      status: 'ok',
      data: {
        diagnostics: {
          custom_ffmpeg: {
            enabled: false,
            configured_path: null,
            redacted_path: null,
            warning_flag: false,
            warning_message: null,
            warnings: [],
            file_present: false,
            fallback_active: false,
            capability_report: null,
          },
          pending_deferred_deletes: 0,
          components: ['yt-dlp', 'qjs', 'ffmpeg', 'whisper-cli', 'ggml-small-q5_1.bin'].map(
            (name) => ({
              component: name,
              kind: name.startsWith('ggml-') ? 'model' : 'bin',
              current_version: '1.0.0',
              previous_version: null,
              bundled_version: '1.0.0',
              can_rollback_to_bundled: false,
              active_source: 'bundled',
              active_path: `resources/components/${name}`,
              versions: [],
              missing_advice: null,
            })
          ),
        },
        required_components: ['yt-dlp', 'qjs', 'ffmpeg', 'whisper-cli', 'ggml-small-q5_1.bin'],
        manifest: null,
        manifest_url_config: {
          url: 'https://github.com/mdwipasha/klypwise-releases/releases/download/manifest-beta/manifest.json',
          sig_url:
            'https://github.com/mdwipasha/klypwise-releases/releases/download/manifest-beta/manifest.json.sig',
          can_override_in_ui: false,
        },
        disk_space: {
          available_bytes: 50 * 1024 ** 3,
          required_bytes: 1_000_000_000,
          sufficient: true,
          data_root_redacted: '<LOCALAPPDATA>\\Klypwise-Dev',
          is_default_data_root: true,
          is_onedrive: false,
        },
        speech_model: {
          active_model: 'small-q5_1',
          recommended_model: 'small-q5_1',
          is_user_override: false,
          downgrade_suggested: false,
          suggested_lighter_model: null,
          consecutive_slow_runs: 0,
          options: [],
        },
        auto_update_check_enabled: false,
      },
    });
    vi.mocked(commands.getAboutInfo).mockResolvedValue({
      status: 'ok',
      data: {
        app_name: 'Klypwise',
        version: '0.1.0-beta.1',
        build_id: 'test123',
        platform: 'windows',
        data_root_redacted: '<LOCALAPPDATA>\\Klypwise-Dev',
        is_default_data_root: true,
        beta_guide_url: 'https://github.com/mdwipasha/klypwise/blob/main/docs/qa/BETA_GUIDE_ID.md',
        manifest_url:
          'https://github.com/mdwipasha/klypwise-releases/releases/download/manifest-beta/manifest.json',
        ffmpeg_source_info: 'LGPLv3',
        ffmpeg_override_active: false,
        ffmpeg_override_path_redacted: null,
        third_party_notices: 'Notices',
        components: [],
      },
    });
  });

  it('persists sidebar collapse state across restarts and routes Hasil klip, Template, and Pengaturan sections', async () => {
    const user = userEvent.setup();
    const { unmount } = render(<App />);

    const sidebar = await screen.findByTestId('app-sidebar');
    expect(sidebar).toHaveAttribute('data-collapsed', 'false');
    expect(screen.getByTestId('sidebar-health-indicator')).toHaveTextContent('Komponen siap');

    await user.click(screen.getByTestId('sidebar-collapse-toggle'));
    expect(sidebar).toHaveAttribute('data-collapsed', 'true');
    expect(window.localStorage.getItem(SIDEBAR_COLLAPSED_STORAGE_KEY)).toBe('1');
    unmount();

    // Remount reads persisted collapsed state
    render(<App />);
    const remountedSidebar = await screen.findByTestId('app-sidebar');
    expect(remountedSidebar).toHaveAttribute('data-collapsed', 'true');

    // Real Hasil klip screen replaces M2.0 placeholder
    await user.click(screen.getByTestId('nav-clips'));
    expect(await screen.findByTestId('clips-empty-state')).toHaveTextContent(
      'Belum ada hasil klip'
    );

    await user.click(screen.getByTestId('nav-templates'));
    expect(await screen.findByTestId('placeholder-templates-view')).toHaveTextContent(
      'Template kampanye belum tersedia'
    );

    // Pengaturan hosts Pembaruan komponen, Diagnostik, and Tentang sub-tabs
    await user.click(screen.getByTestId('nav-settings'));
    expect(await screen.findByTestId('settings-shell-view')).toBeInTheDocument();

    await user.click(screen.getByTestId('settings-tab-components'));
    expect(await screen.findByTestId('components-updates-idle')).toBeInTheDocument();

    await user.click(screen.getByTestId('settings-tab-diagnostics'));
    expect(await screen.findByTestId('diagnostics-report-preview')).toHaveTextContent(
      'KW-1234-5678'
    );

    await user.click(screen.getByTestId('settings-tab-about'));
    expect(await screen.findByTestId('about-view')).toHaveTextContent('0.1.0-beta.1');
  });
});
