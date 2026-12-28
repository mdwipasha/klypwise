import { expect, Page, test } from '@playwright/test';

interface MockScenario {
  projects?: unknown[];
  exports?: unknown[];
  probeMode?: 'success' | 'error';
}

async function installMockIpc(page: Page, scenario: MockScenario = {}): Promise<void> {
  await page.addInitScript((opts: MockScenario) => {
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
      speech_model: settingsOverview.speech_state,
      auto_update_check_enabled: false,
    };

    const projectItems = opts.projects ?? [];
    const exportItems = opts.exports ?? [];

    Object.defineProperty(window, '__TAURI_INTERNALS__', {
      configurable: true,
      value: {
        metadata: {
          currentWindow: { label: 'main' },
          currentWebview: { windowLabel: 'main', label: 'main' },
        },
        callbacks,
        transformCallback(cb: (payload: unknown) => void) {
          const id = nextCbId++;
          callbacks.set(id, cb);
          return id;
        },
        unregisterCallback(id: number) {
          callbacks.delete(id);
        },
        runCallback(id: number, data: unknown) {
          callbacks.get(id)?.(data);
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
            case 'list_projects_library':
              return projectItems;
            case 'list_recent_projects':
              return (projectItems as Array<{ project: unknown }>).map((i) => i.project);
            case 'list_jobs':
              return [];
            case 'get_exports_unseen_count':
              return 0;
            case 'mark_exports_seen':
              return 0;
            case 'backfill_export_thumbnails':
              return 0;
            case 'list_exports':
              return {
                items: exportItems,
                next_cursor: null,
                total_count: exportItems.length,
                unseen_count: 0,
              };
            case 'probe_youtube_url':
              if (opts.probeMode === 'error') {
                throw {
                  code: 'E_YT_UNAVAILABLE',
                  message_key: 'err.E_YT_UNAVAILABLE.members_only',
                  message: 'Video ini khusus member.',
                  detail: 'availability=subscriber_only',
                  disk_bounds: null,
                };
              }
              return {
                probe_info: {
                  id: 'dQw4w9WgXcQ',
                  title: 'INI GAME SERU PARAH!!! - Deceit 2',
                  channel: 'Nugi Darmawan',
                  duration_seconds: 3602,
                  live_status: 'was_live',
                  availability: 'public',
                  playable_in_embed: true,
                  was_live: true,
                  is_live: false,
                  estimated_bytes_per_second: 150_000,
                  has_avc1_1080p: true,
                  preview_mode: 'embed',
                },
                project: {
                  id: 'proj-demo-1',
                  title: 'INI GAME SERU PARAH!!! - Deceit 2',
                  channel: 'Nugi Darmawan',
                  source_provider: 'youtube',
                  source_video_id: 'dQw4w9WgXcQ',
                  source_url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
                  duration_seconds: 3602,
                  live_status: 'was_live',
                  preview_mode: 'embed',
                  suggested_start_seconds: null,
                  range_start_ms: null,
                  range_end_ms: null,
                  status: 'probed',
                  composition_hash: null,
                  created_at: 1764650000,
                  updated_at: 1764650000,
                },
                suggested_start_seconds: null,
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
              return { state: 'running', port: 8080, url: 'http://127.0.0.1:8080', error: null };
            case 'dev_run_fake_sidecar':
              return { exit_code: 0, lines: ['ok'], stderr_tail: '', elapsed_ms: 10 };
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
                free_disk_space_bytes: 50e9,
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
      },
    });
    Object.defineProperty(window, '__TAURI_EVENT_PLUGIN_INTERNALS__', {
      configurable: true,
      value: { unregisterListener() {} },
    });
  }, scenario);
}

const SAMPLE_PROJECTS = [
  {
    project: {
      id: 'proj-1',
      title: 'INI GAME SERU PARAH!!! - Deceit 2',
      channel: 'Nugi Darmawan',
      source_provider: 'youtube',
      source_video_id: 'dQw4w9WgXcQ',
      source_url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      duration_seconds: 602,
      live_status: 'not_live',
      preview_mode: 'embed',
      suggested_start_seconds: null,
      range_start_ms: 339_000,
      range_end_ms: 390_000,
      status: 'downloaded',
      composition_hash: 'hash-1',
      created_at: 1764650000,
      updated_at: 1764650000,
    },
    thumbnail_rel_path: null,
    download_bytes: 124_000_000,
  },
  {
    project: {
      id: 'proj-2',
      title: 'NYAGU YUKS',
      channel: 'berphy',
      source_provider: 'youtube',
      source_video_id: 'aqz-KE-bpKQ',
      source_url: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
      duration_seconds: 22065,
      live_status: 'was_live',
      preview_mode: 'embed',
      suggested_start_seconds: null,
      range_start_ms: null,
      range_end_ms: null,
      status: 'probed',
      composition_hash: null,
      created_at: 1764600000,
      updated_at: 1764600000,
    },
    thumbnail_rel_path: null,
    download_bytes: 0,
  },
];

const SAMPLE_EXPORTS = [
  {
    id: 'exp-1',
    project_id: 'proj-1',
    project_title: 'INI GAME SERU PARAH!!!',
    clip_index: 1,
    output_path: 'C:\\Users\\mock\\Videos\\Klypwise\\deceit_1.mp4',
    duration_ms: 33_000,
    file_size_bytes: 18_600_000,
    width: 1080,
    height: 1920,
    fps: 30,
    encoder: 'h264_mf',
    created_at: 1764645960,
    file_exists: true,
    thumbnail_rel_path: null,
  },
  {
    id: 'exp-2',
    project_id: 'proj-2',
    project_title: 'NYAGU YUKS',
    clip_index: 1,
    output_path: 'C:\\Users\\mock\\Videos\\Klypwise\\nyagu_1.mp4',
    duration_ms: 41_000,
    file_size_bytes: 22_400_000,
    width: 1080,
    height: 1920,
    fps: 30,
    encoder: 'h264_mf',
    created_at: 1764599000,
    file_exists: true,
    thumbnail_rel_path: null,
  },
];

test.describe('M2.1 Beranda & Hasil klip visual baselines', () => {
  test('Beranda empty', async ({ page }) => {
    await installMockIpc(page, { projects: [] });
    await page.goto('/');
    await expect(page.getByTestId('home-recent-empty')).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await expect(page).toHaveScreenshot('beranda-empty.png');
  });

  test('Beranda with projects and delete confirm dialog', async ({ page }) => {
    await installMockIpc(page, { projects: SAMPLE_PROJECTS });
    await page.goto('/');
    await expect(page.getByTestId('recent-project-proj-1')).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await expect(page).toHaveScreenshot('beranda-projects.png');

    await page.getByTestId('project-menu-btn-proj-1').click();
    await page.getByRole('menuitem', { name: 'Hapus data unduhan' }).click();
    await expect(page.getByTestId('confirm-delete-download-dialog')).toBeVisible();
    await expect(page).toHaveScreenshot('beranda-delete-dialog.png');
  });

  test('Beranda probe success and probe error', async ({ page }) => {
    await installMockIpc(page, { projects: [], probeMode: 'success' });
    await page.goto('/');
    await page.getByTestId('home-url-input').fill('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    await page.getByRole('button', { name: 'Cek link' }).click();
    await expect(page.getByTestId('probe-result-card')).toBeVisible();
    await expect(page).toHaveScreenshot('beranda-probe-success.png');

    await installMockIpc(page, { projects: [], probeMode: 'error' });
    await page.goto('/');
    await page.getByTestId('home-url-input').fill('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    await page.getByRole('button', { name: 'Cek link' }).click();
    await expect(page.getByText('E_YT_UNAVAILABLE')).toBeVisible();
    await expect(page).toHaveScreenshot('beranda-probe-error.png');
  });

  test('Hasil klip empty, populated, and missing-file card', async ({ page }) => {
    await installMockIpc(page, { exports: [] });
    await page.goto('/');
    await page.getByTestId('nav-clips').click();
    await expect(page.getByTestId('clips-empty-state')).toBeVisible();
    await expect(page).toHaveScreenshot('hasil-klip-empty.png');

    await installMockIpc(page, { exports: SAMPLE_EXPORTS });
    await page.goto('/');
    await page.getByTestId('nav-clips').click();
    await expect(page.getByTestId('clip-card-exp-1')).toBeVisible();
    await expect(page).toHaveScreenshot('hasil-klip-populated.png');

    await installMockIpc(page, {
      exports: [SAMPLE_EXPORTS[0], { ...SAMPLE_EXPORTS[1], id: 'exp-missing', file_exists: false }],
    });
    await page.goto('/');
    await page.getByTestId('nav-clips').click();
    await expect(page.getByText('File tidak ditemukan')).toBeVisible();
    await expect(page).toHaveScreenshot('hasil-klip-missing.png');
  });
});
