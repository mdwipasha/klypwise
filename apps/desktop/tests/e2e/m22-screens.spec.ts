import { expect, Page, test } from '@playwright/test';

interface MockScenario {
  projectOverrides?: Record<string, unknown>;
  jobs?: unknown[];
  fakeBridgeMode?: 'ready' | 'ad' | 'owner_restricted' | 'timeout';
  mockJobEvent?: Record<string, unknown>;
}

async function installMockIpc(page: Page, scenario: MockScenario = {}): Promise<void> {
  // Intercept the external YouTube bridge URL so Playwright stays 100% offline with zero external requests
  await page.route('https://clipper-bridge.vercel.app/**', async (route) => {
    const mode = scenario.fakeBridgeMode ?? 'ready';
    const overrideDuration = Number(scenario.projectOverrides?.duration_seconds ?? 602);
    const html = `<!doctype html>
<html>
<body style="margin:0;background:#0d0e11;color:#8a8f99;font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;">
  <div style="font-size:13px;">Pemutar YouTube</div>
  <script>
    const mode = ${JSON.stringify(mode)};
    const vodDuration = ${JSON.stringify(overrideDuration)};
    if (mode !== 'timeout') {
      window.addEventListener('message', (ev) => {
        const msg = ev.data || {};
        if (msg.type === 'hello') {
          window.parent.postMessage({ type: 'ready', v: 1, nonce: msg.nonce }, ev.origin);
          if (mode === 'owner_restricted') {
            window.parent.postMessage({ type: 'error', code: 150 }, ev.origin);
          } else {
            window.parent.postMessage({ type: 'state', state: 'paused' }, ev.origin);
            window.parent.postMessage({
              type: 'time',
              current: 340,
              duration: mode === 'ad' ? 15 : vodDuration,
              rate: 1,
              ts: Date.now()
            }, ev.origin);
          }
        }
        if (msg.type === 'load' && mode === 'owner_restricted') {
          window.parent.postMessage({ type: 'state', state: 'ready' }, ev.origin);
        }
      });
    }
  </script>
</body>
</html>`;
    await route.fulfill({ status: 200, contentType: 'text/html', body: html });
  });

  await page.addInitScript((opts: MockScenario) => {
    let nextCbId = 1;
    const callbacks = new Map<number, (payload: unknown) => void>();
    const project = {
      id: 'proj-m22-1',
      title: 'INI GAME SERU PARAH!!! - Deceit 2',
      channel: 'Nugi Darmawan',
      source_provider: 'youtube',
      source_video_id: 'dQw4w9WgXcQ',
      source_url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      duration_seconds: 602,
      live_status: 'not_live',
      preview_mode: 'embed',
      suggested_start_seconds: null,
      range_start_ms: 339_600,
      range_end_ms: 390_000,
      status: 'ranged',
      composition_hash: null,
      created_at: 1764650000,
      updated_at: 1764650000,
      ...(opts.projectOverrides ?? {}),
    };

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

    const jobs = opts.jobs ?? [];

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
              return [{ project, thumbnail_rel_path: null, download_bytes: 0 }];
            case 'list_recent_projects':
              return [project];
            case 'get_project':
              return project;
            case 'update_project_range':
              return project;
            case 'list_jobs':
              return jobs;
            case 'start_generate_job':
              return jobs[0] ?? null;
            case 'get_exports_unseen_count':
              return 0;
            case 'record_preview_event':
              return { embed_disabled_count: 0, fallback_count: 0, config_error_count: 0 };
            case 'get_preview_config':
              return {
                bridge_url: 'https://clipper-bridge.vercel.app',
                bridge_protocol_version: 1,
                control_video_id: 'aqz-KE-bpKQ',
                ready_timeout_ms: 1500,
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

function makeProgressJob(
  status: string,
  stage: string,
  percent: number,
  detail: Record<string, string> = {},
  error: Record<string, unknown> | null = null
) {
  return {
    id: 'job-m22-1',
    project_id: 'proj-m22-1',
    kind: 'generate',
    status,
    stage,
    progress_json: JSON.stringify({
      jobId: 'job-m22-1',
      projectId: 'proj-m22-1',
      kind: 'generate',
      state: status,
      stage: {
        id: stage,
        index: stage === 'probe' ? 0 : stage === 'build' ? 2 : 1,
        count: 3,
        labelKey: `job.stage.${stage}`,
        labelArgs: null,
      },
      stageProgress: { done: percent, total: 100, unit: 'media_seconds' },
      overall: { percent },
      rate:
        status === 'running' && detail.startup !== 'true'
          ? { value: 1.38, unit: 'media_seconds_per_sec', smoothed: true }
          : null,
      eta:
        status === 'running' && detail.startup !== 'true'
          ? { seconds: 25, lowSeconds: 20, highSeconds: 30, confidence: 'high' }
          : null,
      detail,
      error,
      ts: 1764650010000,
    }),
    error_code: error ? String(error.code) : null,
    error_detail: error ? 'Network unreachable' : null,
    idempotency_key: 'k'.repeat(64),
    attempt: 1,
    created_at: 1764650000,
    started_at: 1764650001,
    finished_at: status === 'succeeded' || status === 'failed' ? 1764650020 : null,
  };
}

test.describe('M2.2 Pilih rentang & Progres unduhan visual baselines', () => {
  test.beforeEach(async ({ page }) => {
    page.on('pageerror', (err) => console.error('[m22-pageerror]', err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') console.error('[m22-console-error]', msg.text());
    });
  });

  test('Pilih rentang: ready, timecode-only, ad notice, limit exceeded, long-VOD detail bar', async ({
    page,
  }) => {
    await installMockIpc(page, { fakeBridgeMode: 'ready' });
    await page.goto('/');
    await page
      .getByTestId('recent-project-proj-m22-1')
      .getByRole('button', { name: 'Lanjut' })
      .click();
    await expect(page.getByTestId('range-picker-view')).toBeVisible();
    await expect(page.getByTestId('bridge-player-loading-skeleton')).toBeHidden();
    await page.evaluate(() => document.fonts.ready);
    await expect(page).toHaveScreenshot('range-ready.png');

    await page.getByTestId('range-start-input').fill('00:00:00');
    await page.getByTestId('range-start-input').press('Enter');
    await page.getByTestId('range-end-input').fill('00:10:00');
    await page.getByTestId('range-end-input').press('Enter');
    await expect(page.getByTestId('range-validation-error')).toBeVisible();
    await expect(page).toHaveScreenshot('range-limit-exceeded.png');

    await installMockIpc(page, {
      fakeBridgeMode: 'owner_restricted',
      projectOverrides: { preview_mode: 'timecode_only' },
    });
    await page.goto('/');
    await page
      .getByTestId('recent-project-proj-m22-1')
      .getByRole('button', { name: 'Lanjut' })
      .click();
    await expect(page.getByTestId('timecode-only-panel')).toBeVisible();
    await expect(page).toHaveScreenshot('range-timecode-only.png');

    await installMockIpc(page, { fakeBridgeMode: 'ad' });
    await page.goto('/');
    await page
      .getByTestId('recent-project-proj-m22-1')
      .getByRole('button', { name: 'Lanjut' })
      .click();
    await expect(page.getByTestId('ad-notice-banner')).toBeVisible();
    await expect(page).toHaveScreenshot('range-ad-notice.png');

    await installMockIpc(page, {
      fakeBridgeMode: 'ready',
      projectOverrides: {
        duration_seconds: 14_400,
        range_start_ms: 5_400_000,
        range_end_ms: 5_460_000,
      },
    });
    await page.goto('/');
    await page
      .getByTestId('recent-project-proj-m22-1')
      .getByRole('button', { name: 'Lanjut' })
      .click();
    await expect(page.getByTestId('range-detail-section')).toBeVisible();
    await expect(page).toHaveScreenshot('range-long-vod-detail-bar.png');
  });

  test('Progres unduhan: indeterminate, 42%, cache hit, stall, error, success', async ({
    page,
  }) => {
    const cases: Array<{
      name: string;
      job: ReturnType<typeof makeProgressJob>;
      snap: string;
      clickChip?: boolean;
    }> = [
      {
        name: 'indeterminate',
        job: makeProgressJob('running', 'probe', 2, { startup: 'true' }),
        snap: 'progress-indeterminate.png',
      },
      {
        name: '42%',
        job: makeProgressJob('running', 'download', 42, { startup: 'false', cacheKey: 'ck-1' }),
        snap: 'progress-42pct.png',
      },
      {
        name: 'cache-hit',
        job: makeProgressJob('running', 'build', 90, { startup: 'false', cacheHit: 'true' }),
        snap: 'progress-cache-hit.png',
      },
      {
        name: 'stall',
        job: makeProgressJob('running', 'download', 42, {
          startup: 'false',
          stallStatus: 'slow_warning',
        }),
        snap: 'progress-stall.png',
      },
      {
        name: 'error',
        job: makeProgressJob(
          'failed',
          'download',
          42,
          {},
          {
            code: 'E_NET_OFFLINE',
            messageKey: 'err.E_NET_OFFLINE.body',
            retryable: true,
            actionKeys: ['retry'],
          }
        ),
        snap: 'progress-error.png',
        clickChip: false,
      },
      {
        name: 'success',
        job: makeProgressJob('succeeded', 'build', 100, {
          width: '1920',
          height: '1080',
          fps: '60',
          videoCodec: 'h264',
          sizeBytes: String(18 * 1024 * 1024),
        }),
        snap: 'progress-success.png',
        clickChip: false,
      },
    ];

    for (const c of cases) {
      await installMockIpc(page, { jobs: [c.job] });
      await page.goto('/');
      if (c.job.status === 'running') {
        await page.getByTestId('global-job-activity-chip').click();
      } else {
        await page
          .getByTestId('recent-project-proj-m22-1')
          .getByRole('button', { name: 'Lanjut' })
          .click();
        await page.getByTestId('next-download-button').click();
      }
      await expect(page.getByTestId('download-progress-view')).toBeVisible();
      await expect(page).toHaveScreenshot(c.snap);
    }
  });
});
