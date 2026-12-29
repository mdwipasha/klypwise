import { expect, Page, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SAMPLE_VIDEO_BYTES = fs.readFileSync(path.join(__dirname, 'fixtures', 'sample-editor.mp4'));

interface EditorScenario {
  compositionOverrides?: Record<string, unknown>;
  cropZoomed?: boolean;
  captionJob?: Record<string, unknown> | null;
  exportJobs?: Record<string, unknown>[];
  exportModeEvent?: Record<string, unknown> | null;
}

async function installMockEditorIpc(page: Page, scenario: EditorScenario = {}): Promise<void> {
  // Serve the local 34 KB testsrc MP4 with HTTP Range support so <video> stays 100% offline
  await page.route('http://127.0.0.1:4173/__mock_file__/**', async (route) => {
    const reqHeaders = route.request().headers();
    const total = SAMPLE_VIDEO_BYTES.length;
    const range = reqHeaders['range'];
    if (range) {
      const m = /bytes=(\d+)-(\d*)/.exec(range);
      const start = m ? Number(m[1]) : 0;
      const end = m && m[2] ? Math.min(total - 1, Number(m[2])) : total - 1;
      const chunk = SAMPLE_VIDEO_BYTES.subarray(start, end + 1);
      await route.fulfill({
        status: 206,
        headers: {
          'Content-Type': 'video/mp4',
          'Content-Range': `bytes ${start}-${end}/${total}`,
          'Accept-Ranges': 'bytes',
          'Content-Length': String(chunk.length),
        },
        body: chunk,
      });
      return;
    }
    await route.fulfill({
      status: 200,
      headers: {
        'Content-Type': 'video/mp4',
        'Accept-Ranges': 'bytes',
        'Content-Length': String(total),
      },
      body: SAMPLE_VIDEO_BYTES,
    });
  });

  await page.addInitScript((opts: EditorScenario) => {
    let nextCbId = 1;
    const callbacks = new Map<number, (payload: unknown) => void>();
    const eventHandlers = new Map<string, number[]>();

    const project = {
      id: '44444444-4444-4444-8444-444444444444',
      title: 'INI GAME SERU PARAH!!! - Deceit 2',
      channel: 'Nugi Darmawan',
      source_provider: 'youtube',
      source_video_id: 'aqz-KE-bpKQ',
      source_url: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
      duration_seconds: 6,
      live_status: 'not_live',
      preview_mode: 'embed',
      suggested_start_seconds: null,
      range_start_ms: 1000,
      range_end_ms: 5000,
      status: 'downloaded',
      composition_hash: 'hash-m23-e2e',
      created_at: 1764650000,
      updated_at: 1764650000,
    };

    const baseComp = {
      schemaVersion: 1,
      id: project.id,
      canvas: { width: 1080, height: 1920, fps: 30 },
      sources: [
        {
          id: 'src-1',
          provider: 'youtube',
          videoId: 'aqz-KE-bpKQ',
          path: 'cache/youtube/aqz-KE-bpKQ/src.mp4',
          absoluteStartMs: 0,
          durationMs: 6000,
          width: 1920,
          height: 1080,
          fps: 30,
        },
      ],
      timeline: [{ id: 'seg-1', sourceId: 'src-1', inMs: 1000, outMs: 5000 }],
      layout: {
        mode: 'fill',
        crop: opts.cropZoomed
          ? { x: 0.38, y: 0.3, w: 0.14, h: 0.44 }
          : { x: 0.34, y: 0, w: 0.3164, h: 1 },
      },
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
      },
      overlays: [],
      audio: { gainDb: 0, normalize: { enabled: false, targetLufs: -14 } },
      template: null,
      export: { preset: 'standard', audioKbps: 160 },
      ...(opts.compositionOverrides ?? {}),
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

    const emitEvent = (eventName: string, payload: unknown) => {
      const ids = eventHandlers.get(eventName) ?? [];
      for (const id of ids) {
        callbacks.get(id)?.({ event: eventName, id, payload });
      }
    };

    (window as unknown as { __MOCK_EMIT__?: typeof emitEvent }).__MOCK_EMIT__ = emitEvent;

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
        async invoke(cmd: string, args: Record<string, unknown> = {}) {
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
              return [{ project, thumbnail_rel_path: null, download_bytes: 2_000_000 }];
            case 'list_recent_projects':
              return [project];
            case 'get_project':
              return project;
            case 'get_project_media':
              return {
                project_id: project.id,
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
                duration_ms: 6000,
                absolute_start_ms: 0,
                handle_before_ms: 1000,
                handle_after_ms: 1000,
                max_clip_seconds: 60,
                composition_json: JSON.stringify(baseComp),
                composition_hash: 'hash-m23-e2e',
              };
            case 'get_project_transcript':
              return null;
            case 'generate_project_thumbnails':
              return { frame_rel_paths: [], total_bytes: 0 };
            case 'save_composition':
              return {
                project,
                composition_hash: 'hash-saved',
                composition_json: args.compositionJson ?? JSON.stringify(baseComp),
              };
            case 'estimate_captions_eta':
              return {
                clipAudioSeconds: 4,
                modelId: 'small-q5_1',
                seconds: 22,
                lowSeconds: 15,
                highSeconds: 30,
                confidence: 'medium',
                source: 'prior_range',
                downgradeSuggested: false,
                suggestedLighterModel: null,
              };
            case 'start_captions_job':
              return opts.captionJob ?? null;
            case 'get_export_output_dir':
              return 'C:\\Users\\mock\\Videos\\Klypwise';
            case 'list_export_jobs':
              return opts.exportJobs ?? [];
            case 'start_export_job':
              return opts.exportModeEvent
                ? {
                    id: 'exp-m23-1',
                    project_id: project.id,
                    kind: 'export',
                    status: 'running',
                    stage: 'render',
                    progress_json: JSON.stringify(opts.exportModeEvent),
                    error_code: null,
                    error_detail: null,
                    idempotency_key: 'exp-key-e2e',
                    attempt: 1,
                    created_at: 1,
                    started_at: 1,
                    finished_at: null,
                  }
                : null;
            case 'list_jobs':
              return [];
            case 'get_exports_unseen_count':
              return 0;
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
            case 'plugin:event|listen': {
              const id = nextCbId++;
              const evName = String(args.event ?? '');
              const handler = Number(args.handler ?? -1);
              if (evName && handler >= 0) {
                const list = eventHandlers.get(evName) ?? [];
                list.push(handler);
                eventHandlers.set(evName, list);
              }
              return id;
            }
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

async function openEditor(page: Page): Promise<void> {
  await page.goto('/');
  await page
    .getByTestId('recent-project-44444444-4444-4444-8444-444444444444')
    .getByRole('button', { name: 'Buka' })
    .click();
  await expect(page.getByTestId('editor-view')).toBeVisible();
  await expect(page.getByTestId('editor-preview-viewport')).toBeVisible();
}

const CAPTION_WORDS = [
  { id: 'w1', t0: 0, t1: 450, text: 'Halo', timingSource: 'dtw' },
  { id: 'w2', t0: 450, t1: 900, text: 'teman', timingSource: 'dtw' },
  { id: 'w3', t0: 900, t1: 1500, text: 'selamat', timingSource: 'dtw' },
  { id: 'w4', t0: 1500, t1: 2100, text: 'datang', timingSource: 'dtw' },
];

const CAPTION_STYLE = {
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
};

test.describe('M2.3 Editor visual baselines', () => {
  test('editor-default (1280×800 Bingkai tab)', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await installMockEditorIpc(page);
    await openEditor(page);
    await expect(page.getByTestId('crop-quality-badge')).toContainText('baik');
    await expect(page).toHaveScreenshot('editor-default.png', { animations: 'disabled' });
  });

  test('editor-1024x640 responsive layout without overlap', async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 640 });
    await installMockEditorIpc(page);
    await openEditor(page);
    await expect(page.getByTestId('btn-inspector-toggle')).toBeVisible();
    await expect(page).toHaveScreenshot('editor-1024x640.png', { animations: 'disabled' });
  });

  test('editor-frame-quality-warning (zoomed soft crop)', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await installMockEditorIpc(page, { cropZoomed: true });
    await openEditor(page);
    await expect(page.getByTestId('crop-quality-badge')).toContainText('buram');
    await expect(page).toHaveScreenshot('editor-frame-quality-warning.png', {
      animations: 'disabled',
    });
  });

  test('editor-caption-none', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await installMockEditorIpc(page);
    await openEditor(page);
    await page.getByTestId('tab-captions').click();
    await expect(page.getByTestId('captions-empty-state')).toBeVisible();
    await expect(page).toHaveScreenshot('editor-caption-none.png', { animations: 'disabled' });
  });

  test('editor-caption-running', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await installMockEditorIpc(page, {
      captionJob: {
        id: 'cap-job-e2e',
        project_id: '44444444-4444-4444-8444-444444444444',
        kind: 'captions',
        status: 'running',
        stage: 'transcribe',
        progress_json: JSON.stringify({
          jobId: 'cap-job-e2e',
          projectId: '44444444-4444-4444-8444-444444444444',
          kind: 'captions',
          state: 'running',
          stage: {
            id: 'transcribe',
            index: 1,
            count: 3,
            labelKey: 'job.stage.transcribe',
            labelArgs: null,
          },
          stageProgress: { done: 2, total: 4, unit: 'audio_seconds' },
          overall: { percent: 42 },
          rate: { value: 1.1, unit: 'audio_seconds/s', smoothed: true },
          eta: { seconds: 15, lowSeconds: 10, highSeconds: 20, confidence: 'medium' },
          detail: null,
          error: null,
          ts: 1764650000000,
        }),
        error_code: null,
        error_detail: null,
        idempotency_key: 'cap-key-e2e',
        attempt: 1,
        created_at: 1,
        started_at: 1,
        finished_at: null,
      },
    });
    await openEditor(page);
    await page.getByTestId('tab-captions').click();
    await page.getByTestId('btn-generate-captions').click();
    await expect(page.getByTestId('operation-panel')).toBeVisible();
    await expect(page).toHaveScreenshot('editor-caption-running.png', { animations: 'disabled' });
  });

  test('editor-caption-ready', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await installMockEditorIpc(page, {
      compositionOverrides: {
        captions: {
          enabled: true,
          status: 'ready',
          language: 'id',
          words: CAPTION_WORDS,
          edits: [],
          style: CAPTION_STYLE,
        },
      },
    });
    await openEditor(page);
    await page.getByTestId('tab-captions').click();
    await expect(page.getByTestId('captions-word-list')).toBeVisible();
    await expect(page).toHaveScreenshot('editor-caption-ready.png', { animations: 'disabled' });
  });

  test('editor-caption-stale', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await installMockEditorIpc(page, {
      compositionOverrides: {
        captions: {
          enabled: true,
          status: 'stale',
          language: 'id',
          words: CAPTION_WORDS,
          edits: [],
          style: CAPTION_STYLE,
        },
      },
    });
    await openEditor(page);
    await page.getByTestId('tab-captions').click();
    await expect(page.getByTestId('captions-stale-banner')).toBeVisible();
    await expect(page).toHaveScreenshot('editor-caption-stale.png', { animations: 'disabled' });
  });

  test('editor-timeline-zoomed', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await installMockEditorIpc(page);
    await openEditor(page);
    await page.getByTestId('timeline-zoom-in').click();
    await page.getByTestId('timeline-zoom-in').click();
    await expect(page.getByTestId('timeline-zoom-label')).toContainText('1.6');
    await expect(page).toHaveScreenshot('editor-timeline-zoomed.png', { animations: 'disabled' });
  });

  test('editor-export-confirm', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await installMockEditorIpc(page);
    await openEditor(page);
    await page.getByTestId('btn-export').click();
    await expect(page.getByTestId('export-confirm-panel')).toBeVisible();
    await expect(page.getByTestId('export-checklist-placeholder')).toBeVisible();
    await expect(page).toHaveScreenshot('editor-export-confirm.png', { animations: 'disabled' });
  });

  test('editor-export-progress and fallback notice', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const progressEvent = {
      jobId: 'exp-m23-1',
      projectId: '44444444-4444-4444-8444-444444444444',
      kind: 'export',
      state: 'running',
      stage: {
        id: 'render',
        index: 0,
        count: 3,
        labelKey: 'editor.export.stageRender',
        labelArgs: null,
      },
      stageProgress: { done: 48, total: 100, unit: 'frames' },
      overall: { percent: 48 },
      rate: { value: 2.1, unit: 'x_realtime', smoothed: true },
      eta: { seconds: 12, lowSeconds: 10, highSeconds: 16, confidence: 'medium' },
      detail: { fallbackNotice: 'Encoder h264_nvenc gagal, mencoba h264_mf' },
      error: null,
      ts: 1764650000000,
    };
    await installMockEditorIpc(page, { exportModeEvent: progressEvent });
    await openEditor(page);
    await page.getByTestId('btn-export').click();
    await page.getByTestId('btn-start-export').click();
    await expect(page.getByTestId('export-panel')).toBeVisible();
    await expect(page.getByTestId('export-fallback-notice')).toBeVisible();
    await expect(page).toHaveScreenshot('editor-export-fallback.png', { animations: 'disabled' });
  });

  test('editor-export-success', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const startEvent = {
      jobId: 'exp-m23-1',
      projectId: '44444444-4444-4444-8444-444444444444',
      kind: 'export',
      state: 'running',
      stage: {
        id: 'render',
        index: 0,
        count: 3,
        labelKey: 'editor.export.stageRender',
        labelArgs: null,
      },
      stageProgress: { done: 20, total: 100, unit: 'frames' },
      overall: { percent: 20 },
      rate: null,
      eta: null,
      detail: {},
      error: null,
      ts: 1764650000000,
    };
    await installMockEditorIpc(page, { exportModeEvent: startEvent });
    await openEditor(page);
    await page.getByTestId('btn-export').click();
    await page.getByTestId('btn-start-export').click();
    await expect(page.getByTestId('export-panel')).toBeVisible();

    await page.evaluate(() => {
      const emit = (window as unknown as { __MOCK_EMIT__?: (n: string, p: unknown) => void })
        .__MOCK_EMIT__;
      emit?.('job-event-payload', {
        jobId: 'exp-m23-1',
        projectId: '44444444-4444-4444-8444-444444444444',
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
          outputPath: 'C:\\Users\\mock\\Videos\\Klypwise\\clip.mp4',
          fileSizeBytes: '2345678',
          durationMs: '4000',
          outputWidth: '1080',
          outputHeight: '1920',
          outputFps: '30',
          encoder: 'h264_mf',
        },
        error: null,
        ts: 1764650002000,
      });
    });
    await expect(page.getByTestId('export-success-card')).toBeVisible();
    await expect(page).toHaveScreenshot('editor-export-success.png', { animations: 'disabled' });
  });
});
