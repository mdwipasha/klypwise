import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import {
  CommandRegistry,
  detectShortcutConflicts,
  formatKeyboardEventCombo,
  fuzzyFilterCommands,
  normalizeShortcutCombo,
  RegisteredCommand,
} from '../commands';
import { commands, SettingsOverview } from '../ipc/bindings';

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
      listJobs: vi.fn().mockResolvedValue({ status: 'ok', data: [] }),
      listErrorEvents: vi.fn().mockResolvedValue({ status: 'ok', data: [] }),
      generateDiagnosticsReport: vi.fn().mockResolvedValue({
        status: 'ok',
        data: {
          report_id: 'KW-7777-8888',
          ringkasan_bytes: 24,
          preview_text: '# Klypwise Report (KW-7777-8888)',
          preview_bytes: 32,
          preview_truncated: false,
          full_text: '# Klypwise Report (KW-7777-8888)',
          full_bytes: 32,
          full_truncated: false,
          error_count: 0,
        },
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

describe('M2.0 Central Shortcut Registry & Command Palette (Ctrl K)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    const store = new Map<string, string>();
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      value: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => {
          store.set(k, String(v));
        },
        removeItem: (k: string) => {
          store.delete(k);
        },
        clear: () => store.clear(),
      },
    });
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: vi.fn().mockResolvedValue(undefined) },
    });

    vi.mocked(commands.getAppInfo).mockResolvedValue({
      name: 'Klypwise',
      version: '0.1.0-beta.1',
      platform: 'windows',
    });
    vi.mocked(commands.getWorkspaceStatus).mockResolvedValue({
      is_initialized: true,
      root: 'C:\\Users\\test\\AppData\\Local\\Klypwise-Dev',
      error_code: null,
      error_message: null,
      configured_root_unreachable: false,
      unreachable_root_redacted: null,
    });
    vi.mocked(commands.getCrashRecoveryStatus).mockResolvedValue({
      unclean_shutdown_detected: false,
      previous_started_at: null,
      crash_record: null,
      banner_dismissed: true,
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
    vi.mocked(commands.getSettingsOverview).mockResolvedValue({
      status: 'ok',
      data: makeSettings(),
    });
    vi.mocked(commands.getAboutInfo).mockResolvedValue({
      status: 'ok',
      data: {
        app_name: 'Klypwise',
        version: '0.1.0-beta.1',
        build_id: 'build-m2-0',
        platform: 'windows',
        data_root_redacted: '<LOCALAPPDATA>\\Klypwise-Dev',
        is_default_data_root: true,
        beta_guide_url: 'https://github.com/mdwipasha/klypwise/blob/main/docs/qa/BETA_GUIDE_ID.md',
        manifest_url:
          'https://github.com/mdwipasha/klypwise-releases/releases/download/manifest-beta/manifest.json',
        ffmpeg_source_info: 'LGPLv3',
        ffmpeg_override_active: false,
        ffmpeg_override_path_redacted: null,
        third_party_notices: 'Notice',
        components: [],
      },
    });
  });

  it('normalizes combos cleanly, detects same-scope shortcut conflicts, and enforces contextual scope precedence', () => {
    expect(normalizeShortcutCombo('ctrl+shift+z')).toBe('Mod+Shift+Z');
    expect(normalizeShortcutCombo('Spacebar')).toBe('Space');
    expect(
      formatKeyboardEventCombo({
        key: 'k',
        ctrlKey: true,
        metaKey: false,
        altKey: false,
        shiftKey: false,
      })
    ).toBe('Mod+K');

    const conflictList = detectShortcutConflicts([
      {
        id: 'cmd.a',
        title: 'Cmd A',
        group: 'actions',
        scope: 'global',
        shortcuts: [{ combo: 'Ctrl+N' }],
        run: vi.fn(),
      },
      {
        id: 'cmd.b',
        title: 'Cmd B',
        group: 'actions',
        scope: 'global',
        shortcuts: [{ combo: 'Mod+n' }],
        run: vi.fn(),
      },
    ]);
    expect(conflictList).toEqual([
      { combo: 'Mod+N', scope: 'global', commandIds: ['cmd.a', 'cmd.b'] },
    ]);

    const registry = new CommandRegistry();
    registry.registerSource('s1', [
      {
        id: 'a',
        title: 'A',
        group: 'actions',
        scope: 'global',
        shortcuts: [{ combo: 'Mod+K' }],
        run: vi.fn(),
      },
    ]);
    expect(() =>
      registry.registerSource(
        's2',
        [
          {
            id: 'b',
            title: 'B',
            group: 'actions',
            scope: 'global',
            shortcuts: [{ combo: 'Ctrl+K' }],
            run: vi.fn(),
          },
        ],
        { throwOnConflict: true }
      )
    ).toThrow(/Shortcut conflict/);

    // Editor scope takes precedence over global scope when active
    const globalRun = vi.fn();
    const editorRun = vi.fn();
    const scopedReg = new CommandRegistry();
    scopedReg.registerSource('g', [
      {
        id: 'g.home',
        title: 'Global Home',
        group: 'navigation',
        scope: 'global',
        shortcuts: [{ combo: 'Home' }],
        run: globalRun,
      },
    ]);
    scopedReg.registerSource('e', [
      {
        id: 'e.home',
        title: 'Editor Jump In',
        group: 'editor',
        scope: 'editor',
        shortcuts: [{ combo: 'Home' }],
        run: editorRun,
      },
    ]);
    scopedReg.setActiveScopes(['global', 'editor']);
    const inputEl = document.createElement('input');
    const prevented = vi.fn();
    expect(
      scopedReg.dispatchKeyDown({
        key: 'Home',
        ctrlKey: false,
        metaKey: false,
        altKey: false,
        shiftKey: false,
        target: inputEl,
        preventDefault: prevented,
      })
    ).toBe(false);
    expect(editorRun).not.toHaveBeenCalled();

    expect(
      scopedReg.dispatchKeyDown({
        key: 'Home',
        ctrlKey: false,
        metaKey: false,
        altKey: false,
        shiftKey: false,
        target: document.body,
        preventDefault: prevented,
      })
    ).toBe(true);
    expect(editorRun).toHaveBeenCalledTimes(1);
    expect(globalRun).not.toHaveBeenCalled();
  });

  it('fuzzy-filters palette commands and hides hiddenInPalette commands', () => {
    const cmds: RegisteredCommand[] = [
      {
        id: 'palette.toggle',
        title: 'Toggle Palette',
        group: 'actions',
        scope: 'global',
        hiddenInPalette: true,
        run: vi.fn(),
      },
      {
        id: 'nav.diagnostics',
        title: 'Buka Diagnostik',
        group: 'navigation',
        scope: 'global',
        keywords: ['log', 'error'],
        run: vi.fn(),
      },
      {
        id: 'action.newProject',
        title: 'Proyek baru',
        group: 'actions',
        scope: 'global',
        run: vi.fn(),
      },
    ];

    expect(fuzzyFilterCommands(cmds, '').map((c) => c.id)).toEqual([
      'nav.diagnostics',
      'action.newProject',
    ]);
    expect(fuzzyFilterCommands(cmds, 'bdg').map((c) => c.id)).toEqual(['nav.diagnostics']);
    expect(fuzzyFilterCommands(cmds, 'prybr').map((c) => c.id)).toEqual(['action.newProject']);
  });

  it('opens Command Palette via Ctrl+K, navigates via keyboard, executes actions & shows diagnostics toast', async () => {
    const user = userEvent.setup();
    const writeTextSpy = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined);
    render(<App />);
    await screen.findByTestId('home-url-input');

    // Ctrl+K works even when focused inside the URL input
    const urlInput = screen.getByTestId('home-url-input');
    urlInput.focus();
    fireEvent.keyDown(urlInput, { key: 'k', ctrlKey: true });

    const palette = await screen.findByTestId('command-palette');
    expect(palette).toBeInTheDocument();
    const searchInput = screen.getByTestId('command-palette-input');
    await waitFor(() => expect(searchInput).toHaveFocus());

    // Search & navigate to Diagnostik with Enter
    await user.type(searchInput, 'Diagnostik');
    expect(screen.getByTestId('palette-item-nav.diagnostics')).toBeInTheDocument();
    fireEvent.keyDown(searchInput, { key: 'Enter' });

    expect(await screen.findByTestId('diagnostics-report-preview')).toBeInTheDocument();

    // Open again via sidebar trigger and run "Salin laporan diagnostik"
    await user.click(screen.getByTestId('sidebar-command-trigger'));
    const searchInput2 = await screen.findByTestId('command-palette-input');
    await user.type(searchInput2, 'Salin laporan');
    await user.click(screen.getByTestId('palette-item-action.copyDiagnostics'));

    await waitFor(() =>
      expect(writeTextSpy).toHaveBeenCalledWith('# Klypwise Report (KW-7777-8888)')
    );
    expect(await screen.findByText('Laporan diagnostik disalin ke clipboard.')).toBeInTheDocument();

    // Esc closes an open palette cleanly
    act(() => {
      fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    });
    const searchInput3 = await screen.findByTestId('command-palette-input');
    fireEvent.keyDown(searchInput3, { key: 'Escape' });
    expect(screen.queryByTestId('command-palette')).toBeNull();

    // Ctrl+, jumps straight to Pengaturan General
    fireEvent.keyDown(window, { key: ',', ctrlKey: true });
    expect(await screen.findByTestId('settings-tab-general')).toHaveAttribute(
      'aria-selected',
      'true'
    );

    // Ctrl+N returns to Proyek and focuses the URL input
    fireEvent.keyDown(window, { key: 'n', ctrlKey: true });
    expect(await screen.findByTestId('home-url-input')).toBeInTheDocument();
  });
});
