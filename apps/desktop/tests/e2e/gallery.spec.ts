import { expect, Page, test } from '@playwright/test';

async function installMockTauriIpc(page: Page): Promise<void> {
  await page.addInitScript(() => {
    let nextCbId = 1;
    const callbacks = new Map<number, (payload: unknown) => void>();

    const settingsOverview = {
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
        cpu_model: 'Mock CI CPU',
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

    const componentsOverview = {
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
    };

    const mockInternal = {
      metadata: {
        currentWindow: { label: 'main' },
        currentWebview: { windowLabel: 'main', label: 'main' },
      },
      callbacks,
      transformCallback(callback: (payload: unknown) => void) {
        const id = nextCbId++;
        callbacks.set(id, callback);
        return id;
      },
      unregisterCallback(id: number) {
        callbacks.delete(id);
      },
      runCallback(id: number, data: unknown) {
        const fn = callbacks.get(id);
        if (fn) fn(data);
      },
      convertFileSrc(filePath: string) {
        return `http://127.0.0.1:4173/__mock_file__/${encodeURIComponent(filePath)}`;
      },
      async invoke(cmd: string) {
        switch (cmd) {
          case 'get_app_info':
            return { name: 'Klypwise', version: '0.1.0-beta.1', platform: 'windows' };
          case 'get_workspace_status':
            return {
              is_initialized: true,
              root: 'C:\\Users\\mock\\AppData\\Local\\Klypwise-Dev',
              error_code: null,
              error_message: null,
              configured_root_unreachable: false,
              unreachable_root_redacted: null,
            };
          case 'get_crash_recovery_status':
            return {
              unclean_shutdown_detected: false,
              previous_started_at: null,
              crash_record: null,
              banner_dismissed: true,
            };
          case 'get_components_overview':
            return componentsOverview;
          case 'get_settings_overview':
            return settingsOverview;
          case 'get_about_info':
            return {
              app_name: 'Klypwise',
              version: '0.1.0-beta.1',
              build_id: 'e2e-mock',
              platform: 'windows',
              data_root_redacted: '<LOCALAPPDATA>\\Klypwise-Dev',
              is_default_data_root: true,
              beta_guide_url:
                'https://github.com/mdwipasha/klypwise/blob/main/docs/qa/BETA_GUIDE_ID.md',
              manifest_url:
                'https://github.com/mdwipasha/klypwise-releases/releases/download/manifest-beta/manifest.json',
              ffmpeg_source_info: 'LGPLv3',
              ffmpeg_override_active: false,
              ffmpeg_override_path_redacted: null,
              third_party_notices: 'Notices',
              components: [],
            };
          case 'list_projects_library':
            return [];
          case 'list_recent_projects':
            return [];
          case 'list_jobs':
            return [];
          case 'get_exports_unseen_count':
            return 0;
          case 'mark_exports_seen':
            return 0;
          case 'backfill_export_thumbnails':
            return 0;
          case 'list_exports':
            return { items: [], next_cursor: null, total_count: 0, unseen_count: 0 };
          case 'list_error_events':
            return [];
          case 'generate_diagnostics_report':
            return {
              report_id: 'KW-E2E-0001',
              ringkasan_bytes: 20,
              preview_text: '# Klypwise Report (KW-E2E-0001)',
              preview_bytes: 31,
              preview_truncated: false,
              full_text: '# Klypwise Report (KW-E2E-0001)',
              full_bytes: 31,
              full_truncated: false,
              error_count: 0,
            };
          case 'get_preview_config':
            return {
              bridge_url: 'https://clipper-bridge.vercel.app',
              bridge_protocol_version: 1,
              control_video_id: 'aqz-KE-bpKQ',
              ready_timeout_ms: 6000,
              max_range_seconds: 300,
              download_prior_rt_factor: 1.66,
              download_prior_startup_seconds: 10,
              can_force_timecode_only: false,
            };
          case 'dev_get_fixture_server_status':
          case 'dev_start_fixture_server':
          case 'dev_stop_fixture_server':
            return {
              state: 'running',
              port: 8080,
              url: 'http://127.0.0.1:8080',
              error: null,
            };
          case 'dev_run_fake_sidecar':
            return {
              exit_code: 0,
              lines: ['ok'],
              stderr_tail: '',
              elapsed_ms: 12,
            };
          case 'dev_fetch_manifest':
            return {
              sequence: 1,
              channel: 'beta',
              generated_at: '2026-12-01T00:00:00Z',
              signature_valid: true,
              components: [],
            };
          case 'dev_get_component_diagnostics':
            return componentsOverview.diagnostics;
          case 'dev_get_system_info':
            return {
              schema_version: 1,
              workspace_root: 'C:\\Users\\mock\\AppData\\Local\\Klypwise-Dev',
              redacted_workspace_root: '<LOCALAPPDATA>\\Klypwise-Dev',
              free_disk_space_formatted: '50 GB',
              free_disk_space_bytes: 50_000_000_000,
              platform: 'windows',
              arch: 'x86_64',
            };
          case 'plugin:event|listen':
            return nextCbId++;
          case 'plugin:event|unlisten':
            return null;
          default:
            return null;
        }
      },
    };

    Object.defineProperty(window, '__TAURI_INTERNALS__', {
      configurable: true,
      value: mockInternal,
    });
    Object.defineProperty(window, '__TAURI_EVENT_PLUGIN_INTERNALS__', {
      configurable: true,
      value: {
        unregisterListener(_event: string, id: number) {
          callbacks.delete(id);
        },
      },
    });
  });
}

test.describe('M2.0 Design System Gallery & Bundled Font Isolation', () => {
  test('renders component gallery with zero external font/network requests and matches visual baselines', async ({
    page,
  }) => {
    const externalRequests: string[] = [];
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => {
      console.error('[browser-pageerror]', err.message);
      pageErrors.push(err.message);
    });
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        console.error('[browser-console-error]', msg.text());
      }
    });
    page.on('request', (req) => {
      const url = req.url();
      if (
        !url.startsWith('http://127.0.0.1:') &&
        !url.startsWith('http://localhost:') &&
        !url.startsWith('data:') &&
        !url.startsWith('blob:')
      ) {
        externalRequests.push(url);
      }
    });

    await installMockTauriIpc(page);
    await page.goto('/');

    // Wait for sidebar and verify bundled fonts loaded offline
    const galleryNav = page.getByTestId('nav-gallery');
    await expect(galleryNav).toBeVisible();
    await page.evaluate(() => document.fonts.ready);

    // Open DEV component gallery
    await galleryNav.click();
    const gallery = page.getByTestId('component-gallery');
    await expect(gallery).toBeVisible();
    await expect(page.getByText('Galeri Komponen UI (DEV)')).toBeVisible();

    // Split per-primitive/state snapshots so any visual diff points to a single component.
    await expect(page.getByTestId('gallery-section-logo-tokens')).toHaveScreenshot(
      'primitive-logo-tokens.png'
    );
    await expect(page.getByTestId('gallery-section-buttons')).toHaveScreenshot(
      'primitive-buttons.png'
    );
    await expect(page.getByTestId('gallery-section-inputs')).toHaveScreenshot(
      'primitive-inputs.png'
    );
    await expect(page.getByTestId('gallery-section-controls')).toHaveScreenshot(
      'primitive-controls.png'
    );
    await expect(page.getByTestId('gallery-section-list-banner-ops')).toHaveScreenshot(
      'primitive-list-banner-ops.png'
    );
    await expect(page.getByTestId('gallery-section-overlays-empty')).toHaveScreenshot(
      'primitive-overlays-empty.png'
    );

    // Interactive Dialog state baseline
    await page.getByTestId('gallery-open-dialog').click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page).toHaveScreenshot('state-dialog.png');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();

    // Interactive Toast + Command Palette (Ctrl+K) state baseline
    await page.getByTestId('gallery-trigger-toast').click();
    await expect(page.getByText('Notifikasi contoh berhasil ditampilkan')).toBeVisible();
    await page.keyboard.press('Control+k');
    await expect(page.getByTestId('command-palette')).toBeVisible();
    await expect(page).toHaveScreenshot('state-command-palette.png');

    expect(pageErrors).toEqual([]);
    expect(externalRequests).toEqual([]);
  });
});
