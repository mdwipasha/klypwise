import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ClipsLibraryView } from '../components/ClipsLibraryView';
import { commands, ExportLibraryRecord } from '../ipc/bindings';

vi.mock('@tauri-apps/api/core', async () => {
  const actual =
    await vi.importActual<typeof import('@tauri-apps/api/core')>('@tauri-apps/api/core');
  return {
    ...actual,
    convertFileSrc: vi.fn((p: string) => `http://asset.localhost/${encodeURIComponent(p)}`),
  };
});

vi.mock('../ipc/bindings', async () => {
  const actual = await vi.importActual<typeof import('../ipc/bindings')>('../ipc/bindings');
  return {
    ...actual,
    commands: {
      ...actual.commands,
      listExports: vi.fn(),
      deleteExportEntry: vi.fn(),
      trashExportFile: vi.fn(),
      playExportedFile: vi.fn(),
      openExportFolder: vi.fn(),
      markExportsSeen: vi.fn(),
      backfillExportThumbnails: vi.fn(),
    },
  };
});

function makeClip(overrides?: Partial<ExportLibraryRecord>): ExportLibraryRecord {
  return {
    id: 'exp-1',
    project_id: 'proj-1',
    project_title: 'Podcast Seru',
    clip_index: 1,
    output_path: 'C:\\Users\\test\\Videos\\Klypwise\\podcast_1.mp4',
    duration_ms: 33_000,
    file_size_bytes: 18_600_000,
    width: 1080,
    height: 1920,
    fps: 30,
    encoder: 'h264_mf',
    created_at: 1_760_000_000,
    file_exists: true,
    thumbnail_rel_path: 'cache/exports-thumbs/exp-1.jpg',
    ...overrides,
  };
}

describe('M2.1 ClipsLibraryView (Hasil klip)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(commands.markExportsSeen).mockResolvedValue({ status: 'ok', data: 0 });
    vi.mocked(commands.backfillExportThumbnails).mockResolvedValue({ status: 'ok', data: 0 });
    vi.mocked(commands.deleteExportEntry).mockResolvedValue({ status: 'ok', data: true });
    vi.mocked(commands.trashExportFile).mockResolvedValue({ status: 'ok', data: true });
    vi.mocked(commands.playExportedFile).mockResolvedValue({ status: 'ok', data: null });
    vi.mocked(commands.openExportFolder).mockResolvedValue({ status: 'ok', data: null });
  });

  it('shows empty state when there are no exported clips and clears unseen badge', async () => {
    const onSeen = vi.fn();
    vi.mocked(commands.listExports).mockResolvedValue({
      status: 'ok',
      data: { items: [], next_cursor: null, total_count: 0, unseen_count: 0 },
    });

    render(<ClipsLibraryView locale="id" onGoProjects={vi.fn()} onSeenUpdated={onSeen} />);

    expect(await screen.findByTestId('clips-empty-state')).toBeInTheDocument();
    expect(screen.getByText('Belum ada hasil klip')).toBeInTheDocument();
    await waitFor(() => expect(commands.markExportsSeen).toHaveBeenCalled());
    await waitFor(() => expect(onSeen).toHaveBeenCalledWith(0));
  });

  it('renders populated cards, supports filters, debounced search, play/folder, and pagination', async () => {
    const user = userEvent.setup();
    vi.mocked(commands.listExports)
      .mockResolvedValueOnce({
        status: 'ok',
        data: {
          items: [
            makeClip({ id: 'exp-1', project_title: 'Alpha Stream', clip_index: 1 }),
            makeClip({ id: 'exp-2', project_title: 'Beta Stream', clip_index: 2 }),
          ],
          next_cursor: '1760000000:exp-2',
          total_count: 42,
          unseen_count: 0,
        },
      })
      .mockResolvedValueOnce({
        status: 'ok',
        data: {
          items: [makeClip({ id: 'exp-3', project_title: 'Gamma Stream', clip_index: 3 })],
          next_cursor: null,
          total_count: 42,
          unseen_count: 0,
        },
      })
      .mockResolvedValue({
        status: 'ok',
        data: {
          items: [makeClip({ id: 'exp-1', project_title: 'Alpha Stream', clip_index: 1 })],
          next_cursor: null,
          total_count: 1,
          unseen_count: 0,
        },
      });

    render(
      <ClipsLibraryView locale="id" workspaceRoot="C:\\DataRoot\\Klypwise" onGoProjects={vi.fn()} />
    );

    expect(await screen.findByTestId('clip-card-exp-1')).toBeInTheDocument();
    expect(screen.getByTestId('clips-count-badge')).toHaveTextContent('42 klip');

    await user.click(screen.getByTestId('clip-play-exp-1'));
    expect(commands.playExportedFile).toHaveBeenCalledWith(
      'C:\\Users\\test\\Videos\\Klypwise\\podcast_1.mp4'
    );

    await user.click(screen.getByTestId('clip-folder-exp-1'));
    expect(commands.openExportFolder).toHaveBeenCalledWith('C:\\Users\\test\\Videos\\Klypwise');

    // Pagination load more
    await user.click(screen.getByTestId('clips-load-more'));
    expect(await screen.findByTestId('clip-card-exp-3')).toBeInTheDocument();

    // Filter chip
    await user.click(screen.getByTestId('clips-filter-portrait'));
    await waitFor(() =>
      expect(commands.listExports).toHaveBeenCalledWith('portrait', '', null, 40)
    );

    // Debounced search
    await user.type(screen.getByTestId('clips-search-input'), 'Alpha');
    await waitFor(() =>
      expect(commands.listExports).toHaveBeenCalledWith('portrait', 'Alpha', null, 40)
    );
  });

  it('handles missing file state, remove from list, and Recycle Bin trash confirmation', async () => {
    const user = userEvent.setup();
    vi.mocked(commands.listExports).mockResolvedValue({
      status: 'ok',
      data: {
        items: [
          makeClip({ id: 'exp-missing', file_exists: false, project_title: 'Hilang' }),
          makeClip({ id: 'exp-live', file_exists: true, project_title: 'Masih Ada' }),
        ],
        next_cursor: null,
        total_count: 2,
        unseen_count: 0,
      },
    });

    render(<ClipsLibraryView locale="id" onGoProjects={vi.fn()} />);

    expect(await screen.findByText('File tidak ditemukan')).toBeInTheDocument();
    expect(screen.queryByTestId('clip-play-exp-missing')).toBeNull();
    expect(screen.queryByTestId('clip-folder-exp-missing')).toBeNull();

    // Remove missing clip from list
    await user.click(screen.getByTestId('clip-remove-missing-exp-missing'));
    expect(await screen.findByTestId('confirm-remove-clip-dialog')).toBeInTheDocument();
    await user.click(screen.getByTestId('confirm-remove-clip-btn'));
    await waitFor(() => expect(commands.deleteExportEntry).toHaveBeenCalledWith('exp-missing'));
    expect(screen.queryByTestId('clip-card-exp-missing')).toBeNull();

    // Move live clip to Recycle Bin via overflow menu
    await user.click(screen.getByTestId('clip-menu-btn-exp-live'));
    await user.click(await screen.findByRole('menuitem', { name: 'Hapus file' }));
    expect(await screen.findByTestId('confirm-trash-clip-dialog')).toBeInTheDocument();
    await user.click(screen.getByTestId('confirm-trash-clip-btn'));
    await waitFor(() => expect(commands.trashExportFile).toHaveBeenCalledWith('exp-live'));
    expect(screen.queryByTestId('clip-card-exp-live')).toBeNull();
  });
});
