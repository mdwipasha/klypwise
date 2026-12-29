import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { DownloadProgressView } from '../components/DownloadProgressView';
import { JobEventPayload, JobRecord, ProjectRecord } from '../ipc/bindings';
import { AppShell } from '../shell/AppShell';

function makeProject(): ProjectRecord {
  return {
    id: 'proj-dl-1',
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
    status: 'ranged',
    composition_hash: null,
    created_at: 1_700_000_000,
    updated_at: 1_700_000_000,
  };
}

function makeJob(overrides?: Partial<JobRecord>): JobRecord {
  return {
    id: 'job-dl-1',
    project_id: 'proj-dl-1',
    kind: 'generate',
    status: 'running',
    stage: 'download',
    progress_json: null,
    error_code: null,
    error_detail: null,
    idempotency_key: 'k'.repeat(64),
    attempt: 1,
    created_at: 1_700_000_000,
    started_at: 1_700_000_001,
    finished_at: null,
    ...overrides,
  };
}

function makeEvent(overrides?: Partial<JobEventPayload>): JobEventPayload {
  return {
    jobId: 'job-dl-1',
    projectId: 'proj-dl-1',
    kind: 'generate',
    state: 'running',
    stage: {
      id: 'download',
      index: 1,
      count: 3,
      labelKey: 'job.stage.download',
      labelArgs: null,
    },
    stageProgress: { done: 20, total: 51, unit: 'media_seconds' },
    overall: { percent: 42 },
    rate: { value: 1.38, unit: 'media_seconds_per_sec', smoothed: true },
    eta: { seconds: 25, lowSeconds: 20, highSeconds: 30, confidence: 'high' },
    detail: {
      startup: 'false',
      stallStatus: 'normal',
      handleBeforeMs: '5000',
      handleAfterMs: '5000',
      estimatedBytes: String(24 * 1024 * 1024),
      cacheKey: 'ck-123',
    },
    error: null,
    ts: 1_700_000_010_000,
    ...overrides,
  };
}

describe('M2.2 DownloadProgressView (Progres unduhan)', () => {
  it('renders indeterminate startup then 42% progress, ETA, rate, Details toggle, and cancel dialog', async () => {
    vi.useFakeTimers();
    const project = makeProject();
    const job = makeJob();
    const onCancel = vi.fn().mockResolvedValue(undefined);

    const { rerender } = render(
      <DownloadProgressView
        locale="id"
        project={project}
        job={job}
        liveEvent={makeEvent({
          stage: { id: 'probe', index: 0, count: 3, labelKey: 'job.stage.probe', labelArgs: null },
          overall: { percent: 2 },
          eta: null,
          rate: null,
          detail: { startup: 'true' },
        })}
        onCancelJob={onCancel}
        onRetryJob={vi.fn()}
        onOpenEditor={vi.fn()}
        onPickAnotherRange={vi.fn()}
      />
    );

    expect(screen.getByTestId('download-indeterminate-bar')).toBeInTheDocument();
    expect(screen.getByTestId('download-eta-text')).toHaveTextContent('Menyiapkan unduhan…');
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(screen.getByTestId('download-eta-text')).toHaveTextContent('3 dtk');
    vi.useRealTimers();

    rerender(
      <DownloadProgressView
        locale="id"
        project={project}
        job={job}
        liveEvent={makeEvent()}
        onCancelJob={onCancel}
        onRetryJob={vi.fn()}
        onOpenEditor={vi.fn()}
        onPickAnotherRange={vi.fn()}
      />
    );

    expect(screen.getByTestId('download-percent')).toHaveTextContent('42%');
    expect(screen.getByTestId('download-eta-text')).toHaveTextContent('sekitar 25 dtk lagi');
    expect(screen.getByTestId('download-step-label')).toHaveTextContent('Tahap 2 dari 3');
    expect(screen.getByTestId('download-rate-text')).toHaveTextContent('1,38× kecepatan normal');
    expect(screen.queryByTestId('download-stage-prepare_preview')).not.toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(screen.getByTestId('download-details-toggle'));
    const details = screen.getByTestId('download-details-panel');
    expect(details).toHaveTextContent('00:05:39 – 00:06:30');
    expect(details).toHaveTextContent('−5 dtk / +5 dtk');
    expect(details).toHaveTextContent('Tersedia');

    await user.click(screen.getByTestId('download-cancel-button'));
    expect(screen.getByTestId('cancel-confirm-dialog')).toHaveTextContent('diulang dari awal');
    await user.click(screen.getByTestId('cancel-confirm-stop-btn'));
    await waitFor(() => expect(onCancel).toHaveBeenCalledWith('job-dl-1'));
  });

  it('supports 4-stage proxy variant, cache hit, stall warning, error banner, interrupted, and success', async () => {
    const user = userEvent.setup();
    const project = makeProject();
    const onOpenEditor = vi.fn();
    const onPickAnotherRange = vi.fn();
    const onRetry = vi.fn().mockResolvedValue(null);

    const { rerender } = render(
      <DownloadProgressView
        locale="id"
        project={project}
        job={makeJob()}
        liveEvent={makeEvent({
          stage: {
            id: 'prepare_preview',
            index: 2,
            count: 4,
            labelKey: 'job.stage.preparePreview',
            labelArgs: null,
          },
          overall: { percent: 78 },
          detail: { needsProxy: 'true', stallStatus: 'stalled_retry', cacheHit: 'true' },
        })}
        onCancelJob={vi.fn()}
        onRetryJob={onRetry}
        onOpenEditor={onOpenEditor}
        onPickAnotherRange={onPickAnotherRange}
      />
    );

    expect(screen.getByTestId('download-stage-prepare_preview')).toBeInTheDocument();
    expect(screen.getByTestId('download-step-label')).toHaveTextContent('Tahap 3 dari 4');
    expect(screen.getByTestId('download-cache-hit-notice')).toHaveTextContent(
      'Klip sudah ada — melewati unduhan'
    );
    expect(screen.getByTestId('download-stall-warning')).toBeInTheDocument();

    // Error state
    rerender(
      <DownloadProgressView
        locale="id"
        project={project}
        job={makeJob({ status: 'failed', error_code: 'E_NET_OFFLINE' })}
        liveEvent={makeEvent({
          state: 'failed',
          error: {
            code: 'E_NET_OFFLINE',
            messageKey: 'err.E_NET_OFFLINE.body',
            retryable: true,
            actionKeys: ['retry'],
          },
        })}
        onCancelJob={vi.fn()}
        onRetryJob={onRetry}
        onOpenEditor={onOpenEditor}
        onPickAnotherRange={onPickAnotherRange}
      />
    );
    expect(screen.getByTestId('download-error-banner')).toHaveTextContent('E_NET_OFFLINE');

    // Interrupted state
    rerender(
      <DownloadProgressView
        locale="id"
        project={project}
        job={makeJob({ status: 'interrupted' })}
        liveEvent={null}
        onCancelJob={vi.fn()}
        onRetryJob={onRetry}
        onOpenEditor={onOpenEditor}
        onPickAnotherRange={onPickAnotherRange}
      />
    );
    await user.click(screen.getByRole('button', { name: 'Ulangi' }));
    expect(onRetry).toHaveBeenCalledWith('job-dl-1');

    // Success state
    rerender(
      <DownloadProgressView
        locale="id"
        project={project}
        job={makeJob({ status: 'succeeded', stage: 'build' })}
        liveEvent={makeEvent({
          state: 'succeeded',
          overall: { percent: 100 },
          detail: {
            width: '1920',
            height: '1080',
            fps: '60',
            videoCodec: 'h264',
            sizeBytes: String(18 * 1024 * 1024),
          },
        })}
        onCancelJob={vi.fn()}
        onRetryJob={onRetry}
        onOpenEditor={onOpenEditor}
        onPickAnotherRange={onPickAnotherRange}
      />
    );
    expect(screen.getByTestId('download-success-card')).toHaveTextContent('Klip siap diedit');
    expect(screen.getByTestId('download-success-card')).toHaveTextContent('1920×1080');
    await user.click(screen.getByRole('button', { name: 'Buka editor' }));
    expect(onOpenEditor).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: 'Pilih rentang lain' }));
    expect(onPickAnotherRange).toHaveBeenCalledTimes(1);
  });

  it('displays compact "Mengunduh NN%" activity chip in AppShell header and returns to job on click', async () => {
    const user = userEvent.setup();
    const onClickChip = vi.fn();
    render(
      <AppShell
        locale="id"
        appInfo={{ name: 'Klypwise', version: '0.1.0-beta.1', platform: 'windows' }}
        activeRoute="clips"
        sidebarCollapsed={false}
        onToggleSidebar={vi.fn()}
        onSelectRoute={vi.fn()}
        onOpenCommandPalette={vi.fn()}
        onOpenComponentHealth={vi.fn()}
        healthState="ready"
        headerBreadcrumbs={['Proyek', 'Deceit 2', 'Mengunduh']}
        headerChipJob={makeJob()}
        headerChipEvent={makeEvent()}
        onClickActivityChip={onClickChip}
      >
        <div>Body</div>
      </AppShell>
    );

    const chip = screen.getByTestId('global-job-activity-chip');
    expect(chip).toHaveTextContent('Mengunduh 42%');
    await user.click(chip);
    expect(onClickChip).toHaveBeenCalledWith('proj-dl-1');
  });

  it('clamps displayed percent strictly within 0..100 and keeps progress bar monotonic on valid updates', () => {
    const project = makeProject();
    const job = makeJob();
    const { rerender } = render(
      <DownloadProgressView
        locale="id"
        project={project}
        job={job}
        liveEvent={makeEvent({ overall: { percent: 40 } })}
        onCancelJob={vi.fn()}
        onRetryJob={vi.fn()}
        onOpenEditor={vi.fn()}
        onPickAnotherRange={vi.fn()}
      />
    );
    expect(screen.getByTestId('download-percent')).toHaveTextContent('40%');

    rerender(
      <DownloadProgressView
        locale="id"
        project={project}
        job={job}
        liveEvent={makeEvent({ overall: { percent: 68 } })}
        onCancelJob={vi.fn()}
        onRetryJob={vi.fn()}
        onOpenEditor={vi.fn()}
        onPickAnotherRange={vi.fn()}
      />
    );
    expect(screen.getByTestId('download-percent')).toHaveTextContent('68%');

    rerender(
      <DownloadProgressView
        locale="id"
        project={project}
        job={job}
        liveEvent={makeEvent({ overall: { percent: 145 } })}
        onCancelJob={vi.fn()}
        onRetryJob={vi.fn()}
        onOpenEditor={vi.fn()}
        onPickAnotherRange={vi.fn()}
      />
    );
    expect(screen.getByTestId('download-percent')).toHaveTextContent('100%');
  });
});
