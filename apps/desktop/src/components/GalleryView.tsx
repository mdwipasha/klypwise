import { SupportedLocale } from '@klypwise/i18n';
import {
  Copy,
  Download,
  Film,
  MoreHorizontal,
  Play,
  Plus,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { ReactNode, useState } from 'react';
import { JobEventPayload, JobRecord } from '../ipc/bindings';
import {
  Banner,
  Button,
  Checkbox,
  Chip,
  Dialog,
  EmptyState,
  IconButton,
  Input,
  Kbd,
  ListRow,
  Logo,
  Menu,
  OperationPanel,
  Panel,
  Popover,
  SegmentedControl,
  Select,
  Skeleton,
  Slider,
  StatusBadge,
  Switch,
  Tabs,
  TimecodeInput,
  Tooltip,
  useToast,
} from '../ui';

// Build-isolation verification marker checked absent from release dist/ and exe binaries.
export const GALLERY_DEV_MARKER = '__KLYPWISE_DEV_GALLERY__';

export interface GalleryViewProps {
  locale: SupportedLocale;
  onBackProjects: () => void;
}

function SectionHeader({ title, subtitle }: { title: string; subtitle: string }): ReactNode {
  return (
    <div className="px-4 py-3 border-b border-kw-border-subtle">
      <h2 className="text-[14px] leading-5 font-semibold text-kw-text">{title}</h2>
      <p className="text-[12px] leading-4 text-kw-text-muted mt-0.5">{subtitle}</p>
    </div>
  );
}

const DEMO_JOB: JobRecord = {
  id: 'job-gallery-demo',
  project_id: 'proj-gallery-demo',
  kind: 'generate',
  status: 'running',
  stage: 'download',
  progress_json: null,
  error_code: null,
  error_detail: null,
  idempotency_key: null,
  attempt: 1,
  created_at: 1_760_000_000,
  started_at: 1_760_000_001,
  finished_at: null,
};

const DEMO_JOB_EVENT: JobEventPayload = {
  jobId: 'job-gallery-demo',
  projectId: 'proj-gallery-demo',
  kind: 'generate',
  state: 'running',
  stage: {
    id: 'download',
    index: 1,
    count: 4,
    labelKey: 'job.stage.download',
    labelArgs: null,
  },
  stageProgress: {
    done: 18_500_000,
    total: 41_000_000,
    unit: 'bytes',
  },
  overall: { percent: 45 },
  rate: { value: 2.1, unit: 'Mbps', smoothed: true },
  eta: {
    seconds: 24,
    lowSeconds: 18,
    highSeconds: 32,
    confidence: 'medium',
  },
  detail: null,
  error: null,
  ts: 1_760_000_010,
};

export function GalleryView({ locale, onBackProjects }: GalleryViewProps) {
  const { pushToast } = useToast();

  // Interactive primitive states
  const [inputValue, setInputValue] = useState('https://youtu.be/dQw4w9WgXcQ');
  const [timecodeSeconds, setTimecodeSeconds] = useState(83);
  const [selectValue, setSelectValue] = useState('small-q5_1');
  const [sliderValue, setSliderValue] = useState(18);
  const [switchChecked, setSwitchChecked] = useState(true);
  const [checkboxChecked, setCheckboxChecked] = useState(true);
  const [tabValue, setTabValue] = useState('all');
  const [segValue, setSegValue] = useState('kotak');
  const [dialogOpen, setDialogOpen] = useState(false);

  return (
    <div
      data-testid="component-gallery"
      data-dev-marker={GALLERY_DEV_MARKER}
      className="space-y-6 pb-8"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-kw-border-subtle pb-4">
        <div>
          <h1 className="text-[20px] leading-7 font-semibold tracking-[-0.015em] text-kw-text">
            Galeri Komponen UI (DEV)
          </h1>
          <p className="text-[13px] leading-5 text-kw-text-muted mt-0.5">
            Referensi interaktif seluruh token &amp; primitif desain Klypwise M2.0 dalam semua
            variasi dan state.
          </p>
        </div>
        <Button variant="secondary" size="32" onClick={onBackProjects}>
          Kembali ke Proyek
        </Button>
      </div>

      {/* 1. Brand Logo & Tokens */}
      <Panel
        data-testid="gallery-section-logo-tokens"
        padding="none"
        header={
          <SectionHeader
            title="Logo & Token Warna"
            subtitle="Mark geometris, tile ikon, dan hierarki permukaan gelap."
          />
        }
      >
        <div className="p-4 space-y-4">
          <div className="flex flex-wrap items-center gap-6">
            <div className="flex items-center gap-3 p-3 rounded-kw-md bg-kw-bg border border-kw-border-subtle">
              <Logo variant="mark" size={24} showWordmark locale={locale} />
            </div>
            <div className="flex items-center gap-3 p-3 rounded-kw-md bg-kw-bg border border-kw-border-subtle">
              <Logo variant="tile" size={32} showWordmark locale={locale} />
            </div>
            <div className="flex items-center gap-3 p-3 rounded-kw-md bg-kw-bg border border-kw-border-subtle">
              <Logo variant="tile" size={40} locale={locale} />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2.5">
            {[
              { label: 'bg', cls: 'bg-kw-bg border-kw-border' },
              { label: 'sidebar', cls: 'bg-kw-sidebar border-kw-border' },
              { label: 'surface', cls: 'bg-kw-surface border-kw-border' },
              { label: 'raised', cls: 'bg-kw-raised border-kw-border' },
              { label: 'accent', cls: 'bg-kw-accent border-kw-accent text-kw-bg' },
              { label: 'info', cls: 'bg-kw-info border-kw-info text-kw-bg' },
              { label: 'warning', cls: 'bg-kw-warning border-kw-warning text-kw-bg' },
              { label: 'danger', cls: 'bg-kw-danger border-kw-danger text-kw-text' },
            ].map((sw) => (
              <div
                key={sw.label}
                className="rounded-kw-md border border-kw-border-subtle bg-kw-bg p-2 flex items-center gap-2"
              >
                <span className={`w-5 h-5 rounded-kw-sm border shrink-0 ${sw.cls}`} />
                <span className="font-mono text-[11px] text-kw-text-muted">--kw-{sw.label}</span>
              </div>
            ))}
          </div>
        </div>
      </Panel>

      {/* 2. Buttons & IconButtons */}
      <Panel
        data-testid="gallery-section-buttons"
        padding="none"
        header={
          <SectionHeader
            title="Button & IconButton"
            subtitle="Variasi primary, secondary, ghost, danger &amp; ukuran 28–44 px."
          />
        }
      >
        <div className="p-4 space-y-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <Button variant="primary" size="44" leftIcon={<Plus size={16} strokeWidth={1.5} />}>
              Primary 44
            </Button>
            <Button variant="primary" size="32" leftIcon={<Download size={14} strokeWidth={1.5} />}>
              Primary 32
            </Button>
            <Button variant="secondary" size="32" rightIcon={<Play size={14} strokeWidth={1.5} />}>
              Secondary
            </Button>
            <Button variant="ghost" size="32">
              Ghost
            </Button>
            <Button variant="danger" size="32" leftIcon={<Trash2 size={14} strokeWidth={1.5} />}>
              Danger
            </Button>
            <Button variant="primary" size="32" loading>
              Memuat…
            </Button>
            <Button variant="secondary" size="32" disabled>
              Disabled
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-3 border-t border-kw-border-subtle">
            <IconButton
              label="Pengaturan"
              variant="ghost"
              size="28"
              icon={<Settings size={14} strokeWidth={1.5} />}
            />
            <IconButton
              label="Filter"
              variant="secondary"
              size="32"
              icon={<SlidersHorizontal size={15} strokeWidth={1.5} />}
            />
            <IconButton
              label="Salin"
              variant="primary"
              size="32"
              icon={<Copy size={15} strokeWidth={1.5} />}
            />
            <IconButton
              label="Nonaktif"
              variant="ghost"
              size="32"
              disabled
              icon={<MoreHorizontal size={15} strokeWidth={1.5} />}
            />
          </div>
        </div>
      </Panel>

      {/* 3. Inputs, TimecodeInput, Select */}
      <Panel
        data-testid="gallery-section-inputs"
        padding="none"
        header={
          <SectionHeader
            title="Input, TimecodeInput & Select"
            subtitle="Input standar, validasi timecode (panah atas/bawah), dan select."
          />
        }
      >
        <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-4">
          <Input
            label="URL Video YouTube"
            hint="Tempel tautan video atau Shorts"
            value={inputValue}
            onChange={(ev) => setInputValue(ev.target.value)}
          />
          <Input
            label="Input dengan error"
            value="https://example.invalid"
            error="Tautan bukan dari YouTube yang didukung."
            readOnly
          />
          <Input label="Input nonaktif" value="Terkunci (mode baca saja)" disabled />
          <TimecodeInput
            locale={locale}
            label="Waktu mulai (HH:MM:SS)"
            valueSeconds={timecodeSeconds}
            maxSeconds={600}
            onChangeSeconds={setTimecodeSeconds}
          />
          <Select
            label="Model Transkripsi (Whisper)"
            value={selectValue}
            onChange={(ev) => setSelectValue(ev.target.value)}
            options={[
              { value: 'small-q5_1', label: 'Small (Q5_1 · Rekomendasi)' },
              { value: 'base', label: 'Base (Lebih cepat)' },
            ]}
          />
          <Select
            label="Select nonaktif"
            value="small-q5_1"
            disabled
            options={[{ value: 'small-q5_1', label: 'Small (Q5_1 · Bawaan)' }]}
          />
        </div>
      </Panel>

      {/* 4. Controls: Slider, Switch, Checkbox, Tabs, Segmented, Chip, Kbd */}
      <Panel
        data-testid="gallery-section-controls"
        padding="none"
        header={
          <SectionHeader
            title="Kontrol, Chip, Tab & Kbd"
            subtitle="Slider, Switch, Checkbox (termasuk indeterminate), StatusBadge, Tabs, dan SegmentedControl."
          />
        }
      >
        <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="space-y-4">
            <Slider
              label="Ukuran huruf caption"
              value={sliderValue}
              min={12}
              max={32}
              step={1}
              valueLabel={`${sliderValue} px`}
              onChange={setSliderValue}
            />
            <div className="flex flex-wrap items-center gap-6">
              <Switch
                label="Aktifkan caption"
                checked={switchChecked}
                onCheckedChange={setSwitchChecked}
              />
              <Switch label="Nonaktif" checked={false} disabled onCheckedChange={() => undefined} />
            </div>
            <div className="flex flex-wrap items-center gap-6">
              <Checkbox
                label="Simpan preset"
                checked={checkboxChecked}
                onCheckedChange={setCheckboxChecked}
              />
              <Checkbox
                label="Sebagian dipilih"
                checked={false}
                indeterminate
                onCheckedChange={() => undefined}
              />
              <Checkbox
                label="Terkunci"
                checked={true}
                disabled
                onCheckedChange={() => undefined}
              />
            </div>
          </div>

          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <Chip tone="neutral">Netral</Chip>
              <Chip tone="accent" icon={<Sparkles size={12} strokeWidth={1.5} />}>
                Aksen
              </Chip>
              <StatusBadge tone="accent" dot>
                Siap
              </StatusBadge>
              <StatusBadge tone="warning" dot>
                Perlu cek
              </StatusBadge>
              <StatusBadge tone="danger" dot>
                Gagal
              </StatusBadge>
              <StatusBadge tone="info" dot>
                Info
              </StatusBadge>
              <Kbd>Ctrl K</Kbd>
              <Kbd>Space</Kbd>
              <Kbd>Shift+←</Kbd>
            </div>

            <Tabs
              ariaLabel="Contoh tab galeri"
              variant="underline"
              value={tabValue}
              onChange={setTabValue}
              items={[
                { id: 'all', label: 'Semua' },
                { id: 'ready', label: 'Siap edit' },
                { id: 'exported', label: 'Selesai' },
              ]}
            />

            <SegmentedControl
              ariaLabel="Preset caption"
              value={segValue}
              onChange={setSegValue}
              items={[
                { id: 'bersih', label: 'Bersih' },
                { id: 'tebal', label: 'Tebal' },
                { id: 'kotak', label: 'Kotak' },
              ]}
            />
          </div>
        </div>
      </Panel>

      {/* 5. ListRow, Banner, OperationPanel */}
      <Panel
        data-testid="gallery-section-list-banner-ops"
        padding="none"
        header={
          <SectionHeader
            title="ListRow, Banner & OperationPanel"
            subtitle="Daftar proyek, alert ringkas dengan detail teknis, dan panel progres."
          />
        }
      >
        <div className="p-4 space-y-4">
          <div className="rounded-kw-md border border-kw-border-subtle overflow-hidden bg-kw-bg">
            <ListRow
              thumbnail={
                <div className="w-16 h-9 rounded-kw-sm bg-kw-raised flex items-center justify-center text-kw-accent">
                  <Film size={16} strokeWidth={1.5} />
                </div>
              }
              durationBadge="00:42"
              title="Klip Kampanye Nasional"
              meta="1080×1920 · Diperbarui baru saja"
              status={
                <StatusBadge tone="accent" dot>
                  Siap edit
                </StatusBadge>
              }
              onActivate={() => undefined}
            />
            <ListRow
              thumbnail={
                <div className="w-16 h-9 rounded-kw-sm bg-kw-raised flex items-center justify-center text-kw-text-muted">
                  <Film size={16} strokeWidth={1.5} />
                </div>
              }
              durationBadge="00:18"
              title="Wawancara Pendek"
              meta="Perlu pemeriksaan kualitas sumber"
              status={
                <StatusBadge tone="warning" dot>
                  Perhatian
                </StatusBadge>
              }
              onActivate={() => undefined}
            />
          </div>

          <Banner
            locale={locale}
            tone="error"
            error={{
              code: 'E_NETWORK_TIMEOUT',
              title: 'Unduhan sumber gagal sementara',
              message: 'Koneksi ke YouTube terputus sebelum segmen video selesai diambil.',
              redactedDetail: 'yt-dlp exited with code 1; curl error 28 Operation timed out',
              actions: [{ label: 'Coba lagi', variant: 'primary', onClick: () => undefined }],
            }}
            onOpenDiagnostics={() => undefined}
          />
          <Banner
            locale={locale}
            tone="warning"
            error={{
              code: 'E_DISK_LOW',
              title: 'Ruang penyimpanan hampir penuh',
              message: 'Tersisa 1.4 GB pada lokasi data aktif.',
            }}
          />
          <Banner
            locale={locale}
            tone="info"
            error={{
              code: 'INFO_FFMPEG_LGPL',
              title: 'Komponen FFmpeg bawaan aktif (LGPLv3)',
              message: 'Tidak ada unduhan komponen tambahan yang diperlukan.',
            }}
          />

          <OperationPanel
            locale={locale}
            job={DEMO_JOB}
            liveEvent={DEMO_JOB_EVENT}
            onCancelJob={async () => undefined}
            onRetryJob={async () => undefined}
          />
        </div>
      </Panel>

      {/* 6. Overlays (Dialog, Popover, Menu, Tooltip, Toast) & Empty / Skeleton */}
      <Panel
        data-testid="gallery-section-overlays-empty"
        padding="none"
        header={
          <SectionHeader
            title="Dialog, Popover, Menu, Tooltip, Toast, EmptyState & Skeleton"
            subtitle="Overlay fokus-terperangkap dan state memuat."
          />
        }
      >
        <div className="p-4 space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <Button
              data-testid="gallery-open-dialog"
              variant="secondary"
              size="32"
              onClick={() => setDialogOpen(true)}
            >
              Buka Dialog
            </Button>

            <Menu
              ariaLabel="Menu aksi galeri"
              trigger={({ toggle, ...aria }) => (
                <Button
                  data-testid="gallery-open-menu"
                  variant="secondary"
                  size="32"
                  onClick={toggle}
                  {...aria}
                >
                  Buka Menu
                </Button>
              )}
              items={[
                { id: 'dup', label: 'Duplikat proyek', onSelect: () => undefined },
                { id: 'del', label: 'Hapus proyek', danger: true, onSelect: () => undefined },
              ]}
            />

            <Popover
              trigger={({ toggle, ...aria }) => (
                <Button
                  data-testid="gallery-open-popover"
                  variant="ghost"
                  size="32"
                  onClick={toggle}
                  {...aria}
                >
                  Info Popover
                </Button>
              )}
            >
              <div className="p-2 text-[12px] text-kw-text-muted max-w-[200px]">
                Panel popover ringan tertutup otomatis saat menekan Esc.
              </div>
            </Popover>

            <Tooltip content="Pintasan keyboard: Ctrl K">
              <Button variant="ghost" size="32">
                Arahkan untuk Tooltip
              </Button>
            </Tooltip>

            <Button
              data-testid="gallery-trigger-toast"
              variant="primary"
              size="32"
              onClick={() =>
                pushToast({
                  tone: 'accent',
                  title: 'Notifikasi contoh berhasil ditampilkan',
                  description: 'Toast ini muncul di pojok kanan bawah.',
                })
              }
            >
              Tampilkan Toast
            </Button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <EmptyState
              icon={<Film size={22} strokeWidth={1.5} />}
              title="Belum ada hasil klip"
              description="Klip yang sudah selesai dirender akan muncul di daftar ini."
              actionLabel="Buat proyek baru"
              onAction={() => undefined}
            />
            <div className="p-4 rounded-kw-lg bg-kw-bg border border-kw-border-subtle space-y-3">
              <Skeleton className="h-4 w-2/3" rounded="sm" />
              <Skeleton className="h-4 w-1/2" rounded="sm" />
              <Skeleton className="h-20 w-full" rounded="lg" />
            </div>
          </div>
        </div>
      </Panel>

      <Dialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        locale={locale}
        title="Konfirmasi Dialog Galeri"
        description="Focus trap &amp; tombol Escape aktif saat dialog terbuka."
        footer={
          <>
            <Button variant="secondary" size="32" onClick={() => setDialogOpen(false)}>
              Tutup
            </Button>
            <Button variant="primary" size="32" onClick={() => setDialogOpen(false)}>
              Simpan
            </Button>
          </>
        }
      >
        <p className="text-[13px] leading-5 text-kw-text-muted">
          Tekan <Kbd>Tab</Kbd> untuk berpindah antar elemen di dalam dialog, atau tekan{' '}
          <Kbd>Esc</Kbd> untuk menutup dan mengembalikan fokus ke tombol pemicu.
        </p>
      </Dialog>
    </div>
  );
}
