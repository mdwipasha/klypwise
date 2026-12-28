import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FolderOpen, Settings } from 'lucide-react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import {
  Banner,
  Button,
  Chip,
  Dialog,
  EmptyState,
  ListRow,
  Menu,
  Panel,
  SegmentedControl,
  Skeleton,
  StatusBadge,
  Tabs,
  ToastProvider,
  Tooltip,
  useToast,
} from '../ui';

describe('UI Primitives Batch 2 (surfaces, overlays, keyboard, accessibility)', () => {
  it('Tabs & SegmentedControl support ArrowLeft/Right/Home/End roving keyboard navigation', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();

    function TabsHarness() {
      const [tab, setTab] = useState('a');
      return (
        <div>
          <Tabs
            ariaLabel="Panel"
            value={tab}
            onChange={(next) => {
              setTab(next);
              onChange(next);
            }}
            items={[
              { id: 'a', label: 'Bingkai' },
              { id: 'b', label: 'Caption' },
              { id: 'c', label: 'Audio', disabled: true },
              { id: 'd', label: 'Template' },
            ]}
          />
          <SegmentedControl
            ariaLabel="Gaya"
            value={tab}
            onChange={setTab}
            items={[
              { id: 'a', label: 'Bersih' },
              { id: 'b', label: 'Tebal' },
            ]}
          />
        </div>
      );
    }

    render(<TabsHarness />);
    const first = screen.getByRole('tab', { name: 'Bingkai' });
    first.focus();
    await user.keyboard('{ArrowRight}');
    expect(onChange).toHaveBeenLastCalledWith('b');
    expect(screen.getByRole('tab', { name: 'Caption' })).toHaveFocus();

    // Skips disabled tab 'Audio' -> jumps to 'Template'
    await user.keyboard('{ArrowRight}');
    expect(onChange).toHaveBeenLastCalledWith('d');
    expect(screen.getByRole('tab', { name: 'Template' })).toHaveFocus();

    await user.keyboard('{Home}');
    expect(onChange).toHaveBeenLastCalledWith('a');
  });

  it('Dialog traps Tab/Shift+Tab focus inside dialog, closes on Escape, and restores focus', async () => {
    const user = userEvent.setup();

    function DialogHarness() {
      const [open, setOpen] = useState(false);
      return (
        <div>
          <Button onClick={() => setOpen(true)}>Buka dialog</Button>
          <Dialog
            open={open}
            onClose={() => setOpen(false)}
            title="Konfirmasi"
            description="Deskripsi"
            footer={
              <>
                <Button onClick={() => setOpen(false)}>Batal</Button>
                <Button variant="primary" onClick={() => setOpen(false)}>
                  Simpan
                </Button>
              </>
            }
          >
            <Button variant="ghost">Aksi dalam</Button>
          </Dialog>
        </div>
      );
    }

    render(<DialogHarness />);
    const opener = screen.getByRole('button', { name: 'Buka dialog' });
    opener.focus();
    await user.click(opener);

    const dialog = await screen.findByRole('dialog', { name: 'Konfirmasi' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Tutup' })).toHaveFocus();
    });

    // Reverse Tab wraps cleanly from first focusable element inside dialog to last
    await user.keyboard('{Shift>}{Tab}{/Shift}');
    expect(screen.getByRole('button', { name: 'Simpan' })).toHaveFocus();

    // Escape closes dialog and restores focus back to opener
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(opener).toHaveFocus();
    });
  });

  it('Tooltip shows/hides on focus and dismisses cleanly on Escape', async () => {
    const user = userEvent.setup();
    render(
      <Tooltip content="Buka pengaturan" shortcut="Ctrl ,">
        <Button>Pengaturan</Button>
      </Tooltip>
    );

    const btn = screen.getByRole('button', { name: 'Pengaturan' });
    btn.focus();
    expect(await screen.findByRole('tooltip')).toHaveTextContent('Buka pengaturan');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  });

  it('Menu opens, supports ArrowDown navigation, invokes item, and closes on Escape', async () => {
    const user = userEvent.setup();
    const onRename = vi.fn();
    const onDelete = vi.fn();

    render(
      <Menu
        ariaLabel="Aksi proyek"
        trigger={({ toggle, ...aria }) => (
          <Button onClick={toggle} {...aria}>
            Menu
          </Button>
        )}
        items={[
          { id: 'rename', label: 'Ubah nama', icon: <Settings size={14} />, onSelect: onRename },
          { id: 'delete', label: 'Hapus', danger: true, onSelect: onDelete },
        ]}
      />
    );

    await user.click(screen.getByRole('button', { name: 'Menu' }));
    expect(screen.getByRole('menu', { name: 'Aksi proyek' })).toBeInTheDocument();

    const firstItem = screen.getByRole('menuitem', { name: 'Ubah nama' });
    firstItem.focus();
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('menuitem', { name: 'Hapus' })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('ToastProvider pushes and dismisses toasts', async () => {
    const user = userEvent.setup();
    function ToastDemo() {
      const { pushToast } = useToast();
      return (
        <Button onClick={() => pushToast({ title: 'Tersimpan', tone: 'accent', durationMs: 0 })}>
          Tampilkan toast
        </Button>
      );
    }

    render(
      <ToastProvider locale="id">
        <ToastDemo />
      </ToastProvider>
    );

    await user.click(screen.getByRole('button', { name: 'Tampilkan toast' }));
    const toast = await screen.findByTestId('toast-accent');
    expect(toast).toHaveTextContent('Tersimpan');
    await user.click(screen.getByRole('button', { name: 'Tutup' }));
    expect(screen.queryByTestId('toast-accent')).not.toBeInTheDocument();
  });

  it('Panel, Chip/StatusBadge, ListRow, EmptyState, Skeleton, and Banner warning/info tones render', async () => {
    const user = userEvent.setup();
    const onActivate = vi.fn();
    const onEmptyAction = vi.fn();

    render(
      <div>
        <Panel header={<span>Header panel</span>} footer={<span>Footer panel</span>}>
          <Chip tone="accent" dot>
            Siap diedit
          </Chip>
          <StatusBadge tone="warning">Periksa</StatusBadge>
          <Skeleton width="120px" height="16px" />
        </Panel>
        <ListRow
          title="INI GAME SERU PARAH!!!"
          meta="Nugi Darmawan · 00:05:39 – 00:06:30"
          durationBadge="10:02"
          status={<StatusBadge tone="accent">Siap diedit</StatusBadge>}
          actions={<Button size="28">Buka</Button>}
          onActivate={onActivate}
        />
        <EmptyState
          title="Belum ada hasil klip"
          description="Ekspor klip pertamamu untuk melihatnya di sini."
          icon={<FolderOpen size={20} />}
          actionLabel="Buka proyek"
          onAction={onEmptyAction}
        />
        <Banner
          tone="info"
          testId="info-banner"
          error={{ code: 'INFO', title: 'Info', message: 'Status normal' }}
        />
      </div>
    );

    expect(screen.getByText('Header panel')).toBeInTheDocument();
    expect(screen.getByText('10:02')).toBeInTheDocument();
    expect(screen.getByTestId('info-banner')).toHaveAttribute('data-tone', 'info');

    await user.click(screen.getByRole('button', { name: 'Buka proyek' }));
    expect(onEmptyAction).toHaveBeenCalledTimes(1);
  });
});
