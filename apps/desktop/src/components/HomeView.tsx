import { SupportedLocale, t } from '@klypwise/i18n';
import { convertFileSrc } from '@tauri-apps/api/core';
import { ArrowUpDown, Film, MoreVertical, Trash2 } from 'lucide-react';
import {
  ClipboardEvent,
  FormEvent,
  KeyboardEvent as ReactKeyboardEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AppCommandError,
  commands,
  ComponentsOverview,
  events,
  JobRecord,
  ProbeProjectResponse,
  ProjectLibraryItem,
  ProjectRecord,
  SettingsOverview,
} from '../ipc/bindings';
import {
  Banner,
  Button,
  Chip,
  Dialog,
  ErrorBannerAction,
  IconButton,
  Input,
  ListRow,
  Menu,
  Panel,
  Skeleton,
  toErrorBannerModel,
} from '../ui';
import { formatBytesHuman, formatDurationHms } from '../utils/format';

export type NavTab = 'home' | 'components' | 'diagnostics' | 'settings' | 'about';

interface HomeViewProps {
  locale: SupportedLocale;
  overview: ComponentsOverview | null;
  settings: SettingsOverview | null;
  workspaceRoot?: string | null;
  jobs?: JobRecord[];
  onNavigate: (tab: NavTab) => void;
  onOpenProject?: (project: ProjectRecord) => void;
  onRetryJob?: (jobId: string) => Promise<void>;
}

const RETRYABLE_PROBE_CODES = new Set(['E_NET_OFFLINE', 'E_NET_TIMEOUT', 'E_YT_RATE_LIMITED']);
const INITIAL_VISIBLE_ROWS = 40;
const LOAD_MORE_STEP = 40;

function toLocalAssetUrl(
  workspaceRoot: string | null | undefined,
  relPath: string | null | undefined
): string | null {
  if (!relPath) return null;
  if (!workspaceRoot) return convertFileSrc(relPath);
  const sep = workspaceRoot.includes('\\') ? '\\' : '/';
  const cleanRoot = workspaceRoot.replace(/[\\/]+$/, '');
  const cleanRel = relPath.replace(/\//g, sep).replace(/^[\\/]+/, '');
  return convertFileSrc(`${cleanRoot}${sep}${cleanRel}`);
}

function ProjectThumb({
  src,
  durationSeconds,
  className = 'w-24 h-[54px]',
  alt = '',
}: {
  src: string | null;
  durationSeconds: number;
  className?: string;
  alt?: string;
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  return (
    <div
      className={`relative shrink-0 rounded-kw-sm overflow-hidden bg-kw-raised border border-kw-border-subtle flex items-center justify-center ${className}`}
    >
      {src && !failed ? (
        <img
          src={src}
          alt={alt}
          className="w-full h-full object-cover"
          loading="lazy"
          onError={() => setFailed(true)}
        />
      ) : (
        <Film size={16} strokeWidth={1.5} className="text-kw-text-muted" aria-hidden="true" />
      )}
      {durationSeconds > 0 && (
        <span className="absolute bottom-1 right-1 px-1 py-0.5 rounded-[4px] bg-kw-bg/90 text-kw-text font-mono kw-tnum text-[10px] leading-none">
          {formatDurationHms(durationSeconds)}
        </span>
      )}
    </div>
  );
}

export function HomeView({
  locale,
  overview,
  workspaceRoot,
  jobs = [],
  onNavigate,
  onOpenProject,
  onRetryJob,
}: HomeViewProps) {
  const [urlInput, setUrlInput] = useState('');
  const [isProbing, setIsProbing] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [probeError, setProbeError] = useState<AppCommandError | null>(null);
  const [probeResult, setProbeResult] = useState<ProbeProjectResponse | null>(null);
  const [cancelledNotice, setCancelledNotice] = useState(false);

  const [projects, setProjects] = useState<ProjectLibraryItem[]>([]);
  const [loadingProjects, setLoadingProjects] = useState(true);
  const [sortMode, setSortMode] = useState<'recent' | 'name'>('recent');
  const [visibleLimit, setVisibleLimit] = useState(INITIAL_VISIBLE_ROWS);
  const [selectedRowIdx, setSelectedRowIdx] = useState<number>(-1);

  const [confirmDeleteDownload, setConfirmDeleteDownload] = useState<ProjectLibraryItem | null>(
    null
  );
  const [confirmDeleteProject, setConfirmDeleteProject] = useState<ProjectLibraryItem | null>(null);
  const [deletingDownload, setDeletingDownload] = useState(false);
  const [deletingProject, setDeletingProject] = useState(false);
  const [retryingJobId, setRetryingJobId] = useState<string | null>(null);

  const urlInputRef = useRef<HTMLInputElement | null>(null);
  const activeRequestIdRef = useRef<string | null>(null);
  const timerStartRef = useRef<number | null>(null);

  const required = overview?.required_components ?? [];
  const installedNames = new Set(
    (overview?.diagnostics.components ?? [])
      .filter((c) => Boolean(c.current_version) && c.active_source !== 'missing')
      .map((c) => c.component)
  );
  const allReady = required.length > 0 && required.every((name) => installedNames.has(name));

  const loadProjects = useCallback(async (sort: 'recent' | 'name') => {
    try {
      try {
        if (typeof commands.listProjectsLibrary === 'function') {
          const res = await commands.listProjectsLibrary(sort);
          if (res && res.status === 'ok' && Array.isArray(res.data)) {
            setProjects(res.data);
            return;
          }
        }
      } catch {
        // Fall back to listRecentProjects when library IPC is unavailable in isolated tests
      }
      if (typeof commands.listRecentProjects === 'function') {
        const fallback = await commands.listRecentProjects();
        if (fallback && fallback.status === 'ok' && Array.isArray(fallback.data)) {
          const items: ProjectLibraryItem[] = fallback.data.map((project) => ({
            project,
            thumbnail_rel_path: null,
            download_bytes: 0,
          }));
          if (sort === 'name') {
            items.sort((a, b) =>
              a.project.title.toLowerCase().localeCompare(b.project.title.toLowerCase())
            );
          }
          setProjects(items);
        }
      }
    } catch {
      // Non-fatal in test/startup transitions
    } finally {
      setLoadingProjects(false);
    }
  }, []);

  useEffect(() => {
    void loadProjects(sortMode);
  }, [loadProjects, sortMode]);

  useEffect(() => {
    // Auto-focus URL paste field when user has no projects yet.
    if (!loadingProjects && projects.length === 0 && allReady) {
      urlInputRef.current?.focus();
    }
  }, [loadingProjects, projects.length, allReady]);

  useEffect(() => {
    let disposed = false;
    let unlistenFn: (() => void) | null = null;

    if (typeof events?.probeProgressEvent?.listen === 'function') {
      events.probeProgressEvent
        .listen((ev) => {
          if (disposed) return;
          if (activeRequestIdRef.current && ev.payload.request_id === activeRequestIdRef.current) {
            setElapsedMs((prev) => Math.max(prev, ev.payload.elapsed_ms));
          }
        })
        .then((fn) => {
          if (disposed) fn();
          else unlistenFn = fn;
        })
        .catch(() => undefined);
    }

    return () => {
      disposed = true;
      if (unlistenFn) unlistenFn();
    };
  }, []);

  useEffect(() => {
    if (!isProbing) return;
    timerStartRef.current = Date.now();
    const handle = window.setInterval(() => {
      if (timerStartRef.current !== null) {
        setElapsedMs(Date.now() - timerStartRef.current);
      }
    }, 250);
    return () => window.clearInterval(handle);
  }, [isProbing]);

  const runProbe = useCallback(
    async (rawInput: string) => {
      if (!allReady) return;
      const trimmed = rawInput.trim();
      if (!trimmed) return;

      const reqId =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `probe-${Date.now()}`;

      activeRequestIdRef.current = reqId;
      setProbeError(null);
      setCancelledNotice(false);
      setElapsedMs(0);
      setIsProbing(true);

      try {
        const res = await commands.probeYoutubeUrl(trimmed, reqId);
        if (res.status === 'ok') {
          setProbeResult(res.data);
          setProbeError(null);
          await loadProjects(sortMode);
        } else if (res.error.message_key === 'home.probeCancelled') {
          setCancelledNotice(true);
        } else {
          setProbeResult(null);
          setProbeError(res.error);
        }
      } catch (err) {
        setProbeResult(null);
        setProbeError({
          code: 'E_UNKNOWN',
          message_key: 'err.E_UNKNOWN.body',
          message: err instanceof Error ? err.message : String(err),
          detail: err instanceof Error ? err.message : String(err),
          disk_bounds: null,
        });
      } finally {
        if (activeRequestIdRef.current === reqId) {
          activeRequestIdRef.current = null;
        }
        setIsProbing(false);
      }
    },
    [allReady, loadProjects, sortMode]
  );

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    void runProbe(urlInput);
  };

  const handlePaste = (e: ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData?.getData('text');
    if (typeof pasted === 'string') {
      e.preventDefault();
      setUrlInput(pasted.trim());
    }
  };

  const handleCancelProbe = async () => {
    const reqId = activeRequestIdRef.current;
    if (!reqId) return;
    await commands.cancelYoutubeProbe(reqId).catch(() => undefined);
  };

  const handleConfirmDeleteProject = async () => {
    if (!confirmDeleteProject) return;
    const projectId = confirmDeleteProject.project.id;
    setDeletingProject(true);
    try {
      let deleted = false;
      if (typeof commands.deleteProjectWithStats === 'function') {
        const res = await commands.deleteProjectWithStats(projectId);
        deleted = res.status === 'ok' && res.data.deleted;
      } else {
        const res = await commands.deleteProject(projectId);
        deleted = res.status === 'ok' && res.data;
      }
      if (deleted) {
        setProjects((prev) => prev.filter((item) => item.project.id !== projectId));
        setProbeResult((prev) => (prev && prev.project.id === projectId ? null : prev));
        setConfirmDeleteProject(null);
      }
    } finally {
      setDeletingProject(false);
    }
  };

  const handleConfirmDeleteDownload = async () => {
    if (!confirmDeleteDownload) return;
    const projectId = confirmDeleteDownload.project.id;
    setDeletingDownload(true);
    try {
      let updated: ProjectRecord | null = null;
      if (typeof commands.deleteProjectDownloadDataWithStats === 'function') {
        const res = await commands.deleteProjectDownloadDataWithStats(projectId);
        if (res.status === 'ok') updated = res.data.project;
      } else {
        const res = await commands.deleteProjectDownloadData(projectId);
        if (res.status === 'ok') updated = res.data;
      }
      if (updated) {
        setProjects((prev) =>
          prev.map((item) =>
            item.project.id === projectId ? { ...item, project: updated, download_bytes: 0 } : item
          )
        );
        setConfirmDeleteDownload(null);
      }
    } finally {
      setDeletingDownload(false);
    }
  };

  const handleRetryInterruptedProject = async (proj: ProjectRecord, jobId: string) => {
    setRetryingJobId(jobId);
    try {
      if (onRetryJob) {
        await onRetryJob(jobId);
      } else {
        await commands.retryJob(jobId);
      }
      onOpenProject?.(proj);
    } finally {
      setRetryingJobId(null);
    }
  };

  const errorBannerModel = useMemo(() => {
    if (!probeError) return null;
    const actions: ErrorBannerAction[] = [];
    if (RETRYABLE_PROBE_CODES.has(probeError.code)) {
      actions.push({
        label: t('home.retryButton', undefined, locale),
        variant: 'primary',
        onClick: () => void runProbe(urlInput),
      });
    }
    if (probeError.code === 'E_COMPONENT_MISSING') {
      actions.push({
        label: t('home.goComponents', undefined, locale),
        variant: 'primary',
        onClick: () => onNavigate('components'),
      });
    }
    return toErrorBannerModel(probeError, locale, actions);
  }, [locale, onNavigate, probeError, runProbe, urlInput]);

  const sortedVisible = useMemo(() => projects.slice(0, visibleLimit), [projects, visibleLimit]);
  const remainingCount = Math.max(0, projects.length - sortedVisible.length);

  const probeResultThumbRel = useMemo(() => {
    if (!probeResult) return null;
    const found = projects.find((item) => item.project.id === probeResult.project.id);
    return found?.thumbnail_rel_path ?? null;
  }, [probeResult, projects]);

  const handleListKeyDown = (ev: ReactKeyboardEvent<HTMLDivElement>) => {
    if (sortedVisible.length === 0) return;
    if (ev.key === 'ArrowDown') {
      ev.preventDefault();
      setSelectedRowIdx((prev) => Math.min(sortedVisible.length - 1, prev + 1));
    } else if (ev.key === 'ArrowUp') {
      ev.preventDefault();
      setSelectedRowIdx((prev) => Math.max(0, prev <= 0 ? 0 : prev - 1));
    } else if (ev.key === 'Enter' && selectedRowIdx >= 0) {
      const target = sortedVisible[selectedRowIdx];
      if (target) {
        ev.preventDefault();
        onOpenProject?.(target.project);
      }
    } else if (ev.key === 'Delete' && selectedRowIdx >= 0) {
      const target = sortedVisible[selectedRowIdx];
      if (target) {
        ev.preventDefault();
        setConfirmDeleteProject(target);
      }
    }
  };

  return (
    <div className="max-w-[900px] mx-auto py-8 px-2 space-y-6">
      {/* Hero heading + subtitle matching Beranda@2x.png */}
      <header className="space-y-1">
        <h1 className="text-[24px] leading-8 font-semibold tracking-[-0.02em] text-kw-text">
          {t('home.title', undefined, locale)}
        </h1>
        <p className="text-[13px] leading-5 text-kw-text-muted">
          {t('home.subtitle', undefined, locale)}
        </p>
      </header>

      {/* Component-readiness gate banner (restyled M1.9 guard) */}
      {!allReady && overview !== null && (
        <Banner
          tone="warning"
          locale={locale}
          testId="home-components-gate"
          error={{
            code: 'E_COMPONENT_MISSING',
            title: t('home.componentsGateTitle', undefined, locale),
            message: t('home.componentsGateBody', undefined, locale),
            actions: [
              {
                label: t('home.componentsGateButton', undefined, locale),
                variant: 'primary',
                onClick: () => onNavigate('components'),
              },
            ],
          }}
        />
      )}

      {/* Hero paste bar (44 px) + primary Cek link button */}
      <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row items-stretch gap-3">
        <div className="flex-1 min-w-0">
          <Input
            ref={urlInputRef}
            id="youtube-url-input"
            data-testid="home-url-input"
            aria-label={t('home.urlLabel', undefined, locale)}
            size="44"
            type="text"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            onPaste={handlePaste}
            placeholder={t('home.urlPlaceholder', undefined, locale)}
            disabled={isProbing || !allReady}
          />
        </div>
        <Button
          type="submit"
          variant="primary"
          size="44"
          loading={isProbing}
          disabled={isProbing || !allReady || !urlInput.trim()}
          className="px-6 shrink-0"
        >
          {isProbing
            ? t('home.checkingButton', undefined, locale)
            : t('home.checkLinkButton', undefined, locale)}
        </Button>
      </form>

      {/* Inline probe loading state */}
      {isProbing && (
        <Panel data-testid="probe-loading" padding="md" className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <span
              data-testid="probe-elapsed"
              className="text-[13px] font-mono kw-tnum text-kw-text"
            >
              {t('home.elapsedSeconds', { seconds: Math.floor(elapsedMs / 1000) }, locale)}
            </span>
            <Button variant="secondary" size="28" onClick={() => void handleCancelProbe()}>
              {t('home.cancelProbe', undefined, locale)}
            </Button>
          </div>
          <div className="h-1.5 w-full rounded-kw-full bg-kw-raised overflow-hidden">
            <div className="h-full w-1/3 rounded-kw-full bg-kw-accent animate-pulse" />
          </div>
        </Panel>
      )}

      {/* Cancelled notice */}
      {cancelledNotice && !isProbing && (
        <p className="text-[12px] text-kw-text-muted">
          {t('home.probeCancelled', undefined, locale)}
        </p>
      )}

      {/* Probe error banner */}
      {errorBannerModel && !isProbing && (
        <Banner
          tone={RETRYABLE_PROBE_CODES.has(probeError?.code ?? '') ? 'warning' : 'error'}
          locale={locale}
          error={errorBannerModel}
          onOpenDiagnostics={() => onNavigate('diagnostics')}
        />
      )}

      {/* Inline probe success result panel */}
      {probeResult && !isProbing && (
        <Panel data-testid="probe-result-card" padding="md">
          <div className="flex flex-col sm:flex-row sm:items-center gap-4">
            <ProjectThumb
              src={toLocalAssetUrl(workspaceRoot, probeResultThumbRel)}
              durationSeconds={probeResult.probe_info.duration_seconds}
              className="w-40 h-[90px]"
              alt={probeResult.probe_info.title}
            />
            <div className="flex-1 min-w-0 space-y-2">
              <div className="space-y-0.5">
                <h2 className="text-[14px] leading-5 font-semibold text-kw-text truncate">
                  {probeResult.probe_info.title}
                </h2>
                <p className="text-[12px] leading-4 text-kw-text-muted truncate">
                  {probeResult.probe_info.channel}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Chip tone="neutral">
                  {probeResult.probe_info.was_live ||
                  probeResult.probe_info.live_status === 'was_live'
                    ? t('home.statusRecordedLive', undefined, locale)
                    : t('home.statusVod', undefined, locale)}
                </Chip>
                <Chip tone={probeResult.probe_info.preview_mode === 'embed' ? 'accent' : 'warning'}>
                  {probeResult.probe_info.preview_mode === 'embed'
                    ? t('home.previewAvailable', undefined, locale)
                    : t('home.previewTimecodeOnly', undefined, locale)}
                </Chip>
                {probeResult.suggested_start_seconds !== null &&
                  probeResult.suggested_start_seconds > 0 && (
                    <Chip tone="info" mono>
                      {t(
                        'home.suggestedStartLabel',
                        { time: formatDurationHms(probeResult.suggested_start_seconds) },
                        locale
                      )}
                    </Chip>
                  )}
              </div>
            </div>
            <div className="shrink-0">
              <Button
                variant="primary"
                size="32"
                onClick={() => onOpenProject?.(probeResult.project)}
              >
                {t('home.nextButton', undefined, locale)}
              </Button>
            </div>
          </div>
        </Panel>
      )}

      {/* Proyek terakhir section */}
      <section className="space-y-3 pt-2">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-[13px] leading-5 font-medium text-kw-text-muted">
            {t('home.recentTitle', undefined, locale)}
          </h2>
          {projects.length > 0 && (
            <button
              type="button"
              data-testid="home-sort-toggle"
              onClick={() => setSortMode((prev) => (prev === 'recent' ? 'name' : 'recent'))}
              className="inline-flex items-center gap-1.5 text-[12px] leading-4 text-kw-text-muted hover:text-kw-text transition-colors duration-kw-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-kw-accent rounded-kw-sm px-1.5 py-0.5"
            >
              <ArrowUpDown size={13} strokeWidth={1.5} aria-hidden="true" />
              <span>
                {t('home.sortLabel', undefined, locale)}{' '}
                <strong className="font-medium text-kw-text">
                  {t(
                    sortMode === 'recent' ? 'home.sortRecent' : 'home.sortName',
                    undefined,
                    locale
                  )}
                </strong>
              </span>
            </button>
          )}
        </div>

        {loadingProjects ? (
          <Panel padding="none">
            {[0, 1].map((idx) => (
              <div
                key={idx}
                className="flex items-center gap-4 px-4 py-3 border-b border-kw-border-subtle last:border-b-0"
              >
                <Skeleton className="w-24 h-[54px] shrink-0" rounded="sm" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-4 w-1/2" rounded="sm" />
                  <Skeleton className="h-3 w-1/3" rounded="sm" />
                </div>
                <Skeleton className="h-7 w-16" rounded="sm" />
              </div>
            ))}
          </Panel>
        ) : projects.length === 0 ? (
          <p
            data-testid="home-recent-empty"
            className="text-[13px] leading-5 text-kw-text-muted py-4"
          >
            {t('home.recentEmpty', undefined, locale)}
          </p>
        ) : (
          <>
            <div
              role="listbox"
              aria-label={t('home.recentTitle', undefined, locale)}
              tabIndex={0}
              onKeyDown={handleListKeyDown}
              className="rounded-kw-lg bg-kw-surface border border-kw-border overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-kw-accent"
            >
              {sortedVisible.map((item, idx) => {
                const proj = item.project;
                const activeJob = jobs.find(
                  (j) =>
                    j.project_id === proj.id && (j.status === 'running' || j.status === 'queued')
                );
                const interruptedJob = jobs.find(
                  (j) => j.project_id === proj.id && j.status === 'interrupted'
                );
                const isReady = proj.status === 'downloaded' || proj.status === 'edited';
                const isSelected = idx === selectedRowIdx;

                const statusChip = activeJob ? (
                  <Chip tone="info" dot data-testid={`project-status-badge-${proj.id}`}>
                    {t('home.statusDownloading', undefined, locale)}
                  </Chip>
                ) : interruptedJob ? (
                  <Chip tone="warning" dot data-testid={`project-status-badge-${proj.id}`}>
                    {t('home.statusInterrupted', undefined, locale)}
                  </Chip>
                ) : isReady ? (
                  <Chip tone="accent" data-testid={`project-status-badge-${proj.id}`}>
                    {t('home.statusReadyToEdit', undefined, locale)}
                  </Chip>
                ) : (
                  <Chip tone="neutral" data-testid={`project-status-badge-${proj.id}`}>
                    {t('home.statusPickRange', undefined, locale)}
                  </Chip>
                );

                const hasRange =
                  proj.range_start_ms !== null &&
                  proj.range_end_ms !== null &&
                  proj.range_end_ms > proj.range_start_ms;
                const metaParts: string[] = [proj.channel];
                if (hasRange) {
                  metaParts.push(
                    t(
                      'home.rangeMeta',
                      {
                        start: formatDurationHms(Math.round((proj.range_start_ms ?? 0) / 1000)),
                        end: formatDurationHms(Math.round((proj.range_end_ms ?? 0) / 1000)),
                      },
                      locale
                    )
                  );
                } else if (proj.live_status === 'was_live') {
                  metaParts.push(
                    t(
                      'home.liveMeta',
                      { duration: formatDurationHms(proj.duration_seconds) },
                      locale
                    )
                  );
                } else if (proj.duration_seconds > 0) {
                  metaParts.push(formatDurationHms(proj.duration_seconds));
                }

                const menuItems = [
                  ...(isReady
                    ? [
                        {
                          id: 'delete-download',
                          label: t('home.menuDeleteDownload', undefined, locale),
                          onSelect: () => setConfirmDeleteDownload(item),
                        },
                      ]
                    : []),
                  {
                    id: 'delete-project',
                    label: t('home.menuDeleteProject', undefined, locale),
                    icon: <Trash2 size={14} strokeWidth={1.5} />,
                    danger: true,
                    onSelect: () => setConfirmDeleteProject(item),
                  },
                ];

                return (
                  <ListRow
                    key={proj.id}
                    data-testid={`recent-project-${proj.id}`}
                    className={isSelected ? 'bg-kw-raised/70' : ''}
                    thumbnailClassName="w-24 h-[54px]"
                    thumbnail={
                      <ProjectThumb
                        src={toLocalAssetUrl(workspaceRoot, item.thumbnail_rel_path)}
                        durationSeconds={proj.duration_seconds}
                        className="w-24 h-[54px]"
                        alt={proj.title}
                      />
                    }
                    title={proj.title}
                    meta={<span className="font-mono kw-tnum">{metaParts.join(' · ')}</span>}
                    status={statusChip}
                    onActivate={() => onOpenProject?.(proj)}
                    actions={
                      <div className="flex items-center gap-1.5">
                        {interruptedJob ? (
                          <Button
                            size="28"
                            variant="secondary"
                            data-testid={`retry-interrupted-${proj.id}`}
                            loading={retryingJobId === interruptedJob.id}
                            onClick={() =>
                              void handleRetryInterruptedProject(proj, interruptedJob.id)
                            }
                          >
                            {t('home.actionRetry', undefined, locale)}
                          </Button>
                        ) : (
                          <Button
                            size="28"
                            variant="secondary"
                            onClick={() => onOpenProject?.(proj)}
                          >
                            {t(
                              isReady ? 'home.actionOpen' : 'home.actionContinue',
                              undefined,
                              locale
                            )}
                          </Button>
                        )}
                        <Menu
                          align="right"
                          ariaLabel={t('home.rowMenuAria', { title: proj.title }, locale)}
                          trigger={({ toggle, ...aria }) => (
                            <IconButton
                              size="28"
                              variant="ghost"
                              data-testid={`project-menu-btn-${proj.id}`}
                              label={t('home.rowMenuAria', { title: proj.title }, locale)}
                              icon={<MoreVertical size={15} strokeWidth={1.5} />}
                              onClick={toggle}
                              {...aria}
                            />
                          )}
                          items={menuItems}
                        />
                      </div>
                    }
                  />
                );
              })}
            </div>
            {remainingCount > 0 && (
              <div className="flex justify-center pt-1">
                <Button
                  variant="secondary"
                  size="32"
                  data-testid="home-load-more-projects"
                  onClick={() => setVisibleLimit((prev) => prev + LOAD_MORE_STEP)}
                >
                  {t('home.showMoreProjects', { count: remainingCount }, locale)}
                </Button>
              </div>
            )}
          </>
        )}
      </section>

      {/* Confirm delete download data dialog */}
      <Dialog
        open={Boolean(confirmDeleteDownload)}
        onClose={() => setConfirmDeleteDownload(null)}
        locale={locale}
        data-testid="confirm-delete-download-dialog"
        title={t('home.deleteDownloadTitle', undefined, locale)}
        description={
          confirmDeleteDownload
            ? t(
                'home.deleteDownloadBody',
                {
                  title: confirmDeleteDownload.project.title,
                  size: formatBytesHuman(confirmDeleteDownload.download_bytes),
                },
                locale
              )
            : undefined
        }
        footer={
          <>
            <Button variant="secondary" size="32" onClick={() => setConfirmDeleteDownload(null)}>
              {t('home.cancelAction', undefined, locale)}
            </Button>
            <Button
              variant="danger"
              size="32"
              loading={deletingDownload}
              data-testid="confirm-delete-download-btn"
              onClick={() => void handleConfirmDeleteDownload()}
            >
              {t('home.deleteConfirm', undefined, locale)}
            </Button>
          </>
        }
      >
        <div className="text-[12px] text-kw-text-muted font-mono kw-tnum">
          {confirmDeleteDownload ? formatBytesHuman(confirmDeleteDownload.download_bytes) : ''}
        </div>
      </Dialog>

      {/* Confirm delete project dialog */}
      <Dialog
        open={Boolean(confirmDeleteProject)}
        onClose={() => setConfirmDeleteProject(null)}
        locale={locale}
        data-testid="confirm-delete-project-dialog"
        title={t('home.deleteProjectTitle', undefined, locale)}
        description={
          confirmDeleteProject
            ? t(
                'home.deleteProjectBody',
                {
                  title: confirmDeleteProject.project.title,
                  size: formatBytesHuman(confirmDeleteProject.download_bytes),
                },
                locale
              )
            : undefined
        }
        footer={
          <>
            <Button variant="secondary" size="32" onClick={() => setConfirmDeleteProject(null)}>
              {t('home.cancelAction', undefined, locale)}
            </Button>
            <Button
              variant="danger"
              size="32"
              loading={deletingProject}
              data-testid="confirm-delete-project-btn"
              onClick={() => void handleConfirmDeleteProject()}
            >
              {t('home.deleteConfirm', undefined, locale)}
            </Button>
          </>
        }
      >
        <div className="text-[12px] text-kw-text-muted font-mono kw-tnum">
          {confirmDeleteProject ? formatBytesHuman(confirmDeleteProject.download_bytes) : ''}
        </div>
      </Dialog>
    </div>
  );
}
