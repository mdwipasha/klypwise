import { SupportedLocale, t } from '@klypwise/i18n';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CommandPalette,
  CommandRegistryProvider,
  CommandScope,
  RegisteredCommand,
  useCommandRegistry,
  useRegisterCommands,
} from './commands';
import { ClipsLibraryView } from './components/ClipsLibraryView';
import { DevPanel } from './components/DevPanel';
import { DownloadProgressView } from './components/DownloadProgressView';
import { EditorView } from './components/EditorView';
import { FirstRunNoticeModal } from './components/FirstRunNoticeModal';
import { HomeView, NavTab } from './components/HomeView';
import { RangePickerView } from './components/RangePickerView';
import {
  installGlobalWebViewErrorHandlers,
  WebViewErrorBoundary,
} from './components/WebViewErrorBoundary';
import {
  AppCommandError,
  AppInfo,
  commands,
  ComponentsOverview,
  CrashRecoveryStatus,
  events,
  JobEventPayload,
  JobRecord,
  PreviewConfigResponse,
  ProjectRecord,
  SettingsOverview,
  WorkspaceStatus,
} from './ipc/bindings';
import { AppShell } from './shell/AppShell';
import { PlaceholderEmptyView } from './shell/PlaceholderEmptyView';
import {
  mapLegacyTabToShell,
  readSidebarCollapsed,
  SettingsSection,
  ShellRoute,
  writeSidebarCollapsed,
} from './shell/routes';
import { SettingsShellView } from './shell/SettingsShellView';
import { ComponentHealthState } from './shell/Sidebar';
import { Banner, Button, Dialog, Skeleton, ThemeProvider, ToastProvider, useToast } from './ui';
import { copyTextToClipboard } from './utils/format';

const LazyGalleryView = import.meta.env.DEV
  ? lazy(() => import('./components/GalleryView').then((m) => ({ default: m.GalleryView })))
  : null;

const DEFAULT_PREVIEW_CONFIG: PreviewConfigResponse = {
  bridge_url: 'https://clipper-bridge.vercel.app',
  bridge_protocol_version: 1,
  control_video_id: 'aqz-KE-bpKQ',
  ready_timeout_ms: 6000,
  max_range_seconds: 300,
  download_prior_rt_factor: 1.66,
  download_prior_startup_seconds: 10,
  can_force_timecode_only: false,
};

interface GlobalCommandsBridgeProps {
  locale: SupportedLocale;
  paletteOpen: boolean;
  onSetPaletteOpen: (open: boolean | ((prev: boolean) => boolean)) => void;
  onSelectRoute: (route: ShellRoute) => void;
  onSelectSettingsSection: (section: SettingsSection) => void;
  onNewProject: () => void;
  onToggleSidebar: () => void;
}

function GlobalCommandsBridge({
  locale,
  paletteOpen,
  onSetPaletteOpen,
  onSelectRoute,
  onSelectSettingsSection,
  onNewProject,
  onToggleSidebar,
}: GlobalCommandsBridgeProps) {
  const { pushToast } = useToast();
  const registryCtx = useCommandRegistry();

  const globalCommands = useMemo<RegisteredCommand[]>(() => {
    const items: RegisteredCommand[] = [
      {
        id: 'palette.toggle',
        title: t('palette.title', undefined, locale),
        group: 'actions',
        scope: 'global',
        hiddenInPalette: true,
        shortcuts: [{ combo: 'Mod+K', display: 'Ctrl K', allowInInput: true }],
        run: () => onSetPaletteOpen((prev) => !prev),
      },
      {
        id: 'action.newProject',
        title: t('palette.actionNewProject', undefined, locale),
        group: 'actions',
        scope: 'global',
        keywords: ['proyek baru', 'new project', 'youtube', 'url'],
        shortcuts: [{ combo: 'Mod+N', display: 'Ctrl N', allowInInput: true }],
        run: onNewProject,
      },
      {
        id: 'nav.projects',
        title: t('palette.actionGoProjects', undefined, locale),
        group: 'navigation',
        scope: 'global',
        keywords: ['proyek', 'projects', 'beranda', 'home'],
        run: () => onSelectRoute('projects'),
      },
      {
        id: 'nav.clips',
        title: t('palette.actionGoClips', undefined, locale),
        group: 'navigation',
        scope: 'global',
        keywords: ['hasil klip', 'clips', 'export'],
        run: () => onSelectRoute('clips'),
      },
      {
        id: 'nav.templates',
        title: t('palette.actionGoTemplates', undefined, locale),
        group: 'navigation',
        scope: 'global',
        keywords: ['template', 'kampanye'],
        run: () => onSelectRoute('templates'),
      },
      {
        id: 'nav.settings',
        title: t('palette.actionGoSettings', undefined, locale),
        group: 'navigation',
        scope: 'global',
        keywords: ['pengaturan', 'settings', 'preferensi'],
        shortcuts: [{ combo: 'Mod+,', display: 'Ctrl ,', allowInInput: true }],
        run: () => {
          onSelectRoute('settings');
          onSelectSettingsSection('general');
        },
      },
      {
        id: 'nav.components',
        title: t('palette.actionGoComponents', undefined, locale),
        group: 'navigation',
        scope: 'global',
        keywords: ['komponen', 'pembaruan', 'ffmpeg', 'whisper'],
        run: () => {
          onSelectRoute('settings');
          onSelectSettingsSection('components');
        },
      },
      {
        id: 'nav.diagnostics',
        title: t('palette.actionGoDiagnostics', undefined, locale),
        group: 'navigation',
        scope: 'global',
        keywords: ['diagnostik', 'diagnostics', 'log', 'error'],
        run: () => {
          onSelectRoute('settings');
          onSelectSettingsSection('diagnostics');
        },
      },
      {
        id: 'nav.about',
        title: t('palette.actionGoAbout', undefined, locale),
        group: 'navigation',
        scope: 'global',
        keywords: ['tentang', 'about', 'versi', 'lisensi'],
        run: () => {
          onSelectRoute('settings');
          onSelectSettingsSection('about');
        },
      },
      {
        id: 'action.copyDiagnostics',
        title: t('palette.actionCopyDiagnostics', undefined, locale),
        group: 'actions',
        scope: 'global',
        keywords: ['salin', 'diagnostik', 'laporan', 'copy', 'report'],
        run: async () => {
          const rep = await commands.generateDiagnosticsReport('', false).catch(() => null);
          if (rep && rep.status === 'ok') {
            await copyTextToClipboard(rep.data.preview_text).catch(() => undefined);
            pushToast({
              tone: 'accent',
              title: t('palette.diagnosticsCopied', undefined, locale),
            });
          } else {
            pushToast({
              tone: 'danger',
              title: t('palette.diagnosticsCopyFailed', undefined, locale),
            });
          }
        },
      },
      {
        id: 'action.toggleSidebar',
        title: t('palette.actionToggleSidebar', undefined, locale),
        group: 'actions',
        scope: 'global',
        keywords: ['sidebar', 'ciutkan', 'perluas'],
        run: onToggleSidebar,
      },
    ];

    if (import.meta.env.DEV) {
      items.push({
        id: 'nav.gallery',
        title: t('palette.actionGoGallery', undefined, locale),
        group: 'navigation',
        scope: 'global',
        keywords: ['gallery', 'galeri', 'ui', 'design'],
        run: () => onSelectRoute('gallery'),
      });
    }

    return items;
  }, [
    locale,
    onNewProject,
    onSelectRoute,
    onSelectSettingsSection,
    onSetPaletteOpen,
    onToggleSidebar,
    pushToast,
  ]);

  useRegisterCommands('app-global', globalCommands, { scopeWhenStandalone: 'global' });

  return (
    <CommandPalette
      open={paletteOpen}
      onClose={() => onSetPaletteOpen(false)}
      commands={registryCtx?.commands ?? []}
      locale={locale}
    />
  );
}

function ExportToastBridge({
  locale,
  lastExportEvent,
  onOpenClips,
}: {
  locale: SupportedLocale;
  lastExportEvent: { id: string; outputPath: string | null } | null;
  onOpenClips: () => void;
}) {
  const { pushToast } = useToast();
  const seenIdRef = useRef('');

  useEffect(() => {
    if (!lastExportEvent || seenIdRef.current === lastExportEvent.id) return;
    seenIdRef.current = lastExportEvent.id;
    const outPath = lastExportEvent.outputPath;
    const folder = outPath
      ? outPath.slice(0, Math.max(outPath.lastIndexOf('\\'), outPath.lastIndexOf('/')))
      : null;

    pushToast({
      tone: 'accent',
      title: t('clips.toastExportedTitle', undefined, locale),
      description: t('clips.toastExportedBody', undefined, locale),
      durationMs: 8000,
      actions: [
        ...(folder
          ? [
              {
                label: t('clips.openFolder', undefined, locale),
                onClick: () => {
                  void commands.openExportFolder(folder);
                },
              },
            ]
          : []),
        {
          label: t('clips.toastViewClips', undefined, locale),
          onClick: onOpenClips,
        },
      ],
    });
  }, [lastExportEvent, locale, onOpenClips, pushToast]);

  return null;
}

function DownloadToastBridge({
  locale,
  lastDownloadEvent,
  onOpenDownload,
}: {
  locale: SupportedLocale;
  lastDownloadEvent: { id: string; projectId: string; succeeded: boolean } | null;
  onOpenDownload: (projectId: string) => void;
}) {
  const { pushToast } = useToast();
  const seenIdRef = useRef('');

  useEffect(() => {
    if (!lastDownloadEvent || seenIdRef.current === lastDownloadEvent.id) return;
    seenIdRef.current = lastDownloadEvent.id;
    pushToast({
      tone: lastDownloadEvent.succeeded ? 'accent' : 'danger',
      title: t(
        lastDownloadEvent.succeeded ? 'job.toastDownloadDoneTitle' : 'job.toastDownloadFailedTitle',
        undefined,
        locale
      ),
      description: t(
        lastDownloadEvent.succeeded ? 'job.toastDownloadDoneBody' : 'job.toastDownloadFailedBody',
        undefined,
        locale
      ),
      durationMs: 8000,
      actions: [
        {
          label: t('job.toastOpenDownload', undefined, locale),
          onClick: () => onOpenDownload(lastDownloadEvent.projectId),
        },
      ],
    });
  }, [lastDownloadEvent, locale, onOpenDownload, pushToast]);

  return null;
}

export function App() {
  const [activeRoute, setActiveRoute] = useState<ShellRoute>('projects');
  const [settingsSection, setSettingsSection] = useState<SettingsSection>('general');
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(readSidebarCollapsed);
  const [paletteOpen, setPaletteOpen] = useState<boolean>(false);
  const [selectedProject, setSelectedProject] = useState<ProjectRecord | null>(null);
  const [projectViewMode, setProjectViewMode] = useState<'range' | 'downloading' | 'editor'>(
    'range'
  );
  const [closeConfirmOpen, setCloseConfirmOpen] = useState(false);
  const [closingApp, setClosingApp] = useState(false);
  const [lastDownloadToast, setLastDownloadToast] = useState<{
    id: string;
    projectId: string;
    succeeded: boolean;
  } | null>(null);
  const [previewConfig, setPreviewConfig] = useState<PreviewConfigResponse>(DEFAULT_PREVIEW_CONFIG);
  const [appInfo, setAppInfo] = useState<AppInfo | null>(null);
  const [wsStatus, setWsStatus] = useState<WorkspaceStatus | null>(null);
  const [overview, setOverview] = useState<ComponentsOverview | null>(null);
  const [settings, setSettings] = useState<SettingsOverview | null>(null);
  const [crashStatus, setCrashStatus] = useState<CrashRecoveryStatus | null>(null);
  const [ipcError, setIpcError] = useState<string | null>(null);
  const [jobs, setJobs] = useState<JobRecord[]>([]);
  const [jobEvents, setJobEvents] = useState<Record<string, JobEventPayload>>({});
  const [jobActionError, setJobActionError] = useState<AppCommandError | null>(null);
  const [noticeSaving, setNoticeSaving] = useState(false);
  const [showNoticeFromSettings, setShowNoticeFromSettings] = useState(false);
  const [prewarmSlowActive, setPrewarmSlowActive] = useState(false);
  const [unseenClipsCount, setUnseenClipsCount] = useState(0);
  const [lastExportToast, setLastExportToast] = useState<{
    id: string;
    outputPath: string | null;
  } | null>(null);

  const locale: SupportedLocale = settings?.language === 'en' ? 'en' : 'id';

  const refreshOverview = useCallback(async (overrideUrl?: string | null) => {
    const res = await commands.getComponentsOverview(overrideUrl ?? null);
    if (res.status === 'ok') {
      setOverview(res.data);
    }
  }, []);

  const refreshJobs = useCallback(async () => {
    try {
      const res = await commands.listJobs(null, 20);
      if (res.status === 'ok') {
        setJobs(res.data);
      }
    } catch {
      // Non-fatal during startup or test harnesses lacking job commands
    }
  }, []);

  const loadInitialState = useCallback(async () => {
    try {
      const [info, ws, crash] = await Promise.all([
        commands.getAppInfo(),
        commands.getWorkspaceStatus(),
        commands.getCrashRecoveryStatus(),
      ]);
      setAppInfo(info);
      setWsStatus(ws);
      setCrashStatus(crash);

      if (ws.is_initialized) {
        const [ovRes, setRes, prevCfg] = await Promise.all([
          commands.getComponentsOverview(null),
          commands.getSettingsOverview(),
          commands.getPreviewConfig().catch(() => DEFAULT_PREVIEW_CONFIG),
        ]);
        if (setRes.status === 'ok') setSettings(setRes.data);
        if (prevCfg) setPreviewConfig(prevCfg);
        await refreshJobs();
        if (typeof commands.getExportsUnseenCount === 'function') {
          void commands
            .getExportsUnseenCount()
            .then((res) => {
              if (res.status === 'ok') setUnseenClipsCount(res.data);
            })
            .catch(() => undefined);
        }
        if (ovRes.status === 'ok') {
          setOverview(ovRes.data);
          // Automatic update check stays disabled until configured release channel exists
          if (ovRes.data.auto_update_check_enabled) {
            const manifestRes = await commands.fetchComponentsManifest(null);
            if (manifestRes.status === 'ok') {
              const refreshed = await commands.getComponentsOverview(null);
              if (refreshed.status === 'ok') setOverview(refreshed.data);
            }
          }
        }
      }
    } catch (err: unknown) {
      setIpcError(err instanceof Error ? err.message : String(err));
    }
  }, [refreshJobs]);

  useEffect(() => {
    const cleanup = installGlobalWebViewErrorHandlers();
    void loadInitialState();
    return cleanup;
  }, [loadInitialState]);

  useEffect(() => {
    let disposed = false;
    let unlistenFn: (() => void) | null = null;
    if (typeof events?.prewarmStatusEvent?.listen === 'function') {
      events.prewarmStatusEvent
        .listen((ev) => {
          if (disposed) return;
          setPrewarmSlowActive(ev.payload.state === 'running');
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
    let disposed = false;
    let unlistenFn: (() => void) | null = null;

    if (typeof events?.jobEventPayload?.listen === 'function') {
      events.jobEventPayload
        .listen((ev) => {
          if (disposed) return;
          const payload = ev.payload;
          setJobEvents((prev) => ({ ...prev, [payload.jobId]: payload }));
          const isTerminal =
            payload.state === 'succeeded' ||
            payload.state === 'failed' ||
            payload.state === 'cancelled' ||
            payload.state === 'interrupted';
          if (isTerminal) {
            void refreshJobs();
            if (payload.state === 'succeeded' && payload.kind === 'export') {
              const outPath = payload.detail?.outputPath ?? null;
              setLastExportToast({ id: payload.jobId, outputPath: outPath });
              if (activeRoute !== 'clips') {
                setUnseenClipsCount((prev) => prev + 1);
              }
            }
            if (
              payload.kind === 'generate' &&
              (payload.state === 'succeeded' || payload.state === 'failed')
            ) {
              const viewingThisDownload =
                activeRoute === 'projects' &&
                projectViewMode === 'downloading' &&
                selectedProject?.id === payload.projectId;
              if (!viewingThisDownload) {
                setLastDownloadToast({
                  id: `${payload.jobId}:${payload.state}`,
                  projectId: payload.projectId,
                  succeeded: payload.state === 'succeeded',
                });
              }
            }
            if (payload.state === 'succeeded' && selectedProject?.id === payload.projectId) {
              void commands.getProject(payload.projectId).then((res) => {
                if (!disposed && res.status === 'ok' && res.data) {
                  setSelectedProject(res.data);
                }
              });
            }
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
  }, [activeRoute, projectViewMode, refreshJobs, selectedProject?.id]);

  const handleStartGenerate = useCallback(
    async (projectId: string): Promise<JobRecord | null> => {
      setJobActionError(null);
      const res = await commands.startGenerateJob(projectId);
      if (res.status === 'ok') {
        await refreshJobs();
        if (typeof commands.getExportsUnseenCount === 'function') {
          void commands
            .getExportsUnseenCount()
            .then((res) => {
              if (res.status === 'ok') setUnseenClipsCount(res.data);
            })
            .catch(() => undefined);
        }
        return res.data;
      }
      setJobActionError(res.error);
      return null;
    },
    [refreshJobs]
  );

  const handleCancelJob = useCallback(
    async (jobId: string): Promise<void> => {
      const res = await commands.cancelJob(jobId);
      if (res.status === 'error') {
        setJobActionError(res.error);
      }
      await refreshJobs();
    },
    [refreshJobs]
  );

  const handleRetryJob = useCallback(
    async (jobId: string): Promise<JobRecord | null> => {
      setJobActionError(null);
      const res = await commands.retryJob(jobId);
      if (res.status === 'ok') {
        await refreshJobs();
        if (typeof commands.getExportsUnseenCount === 'function') {
          void commands
            .getExportsUnseenCount()
            .then((res) => {
              if (res.status === 'ok') setUnseenClipsCount(res.data);
            })
            .catch(() => undefined);
        }
        return res.data;
      }
      setJobActionError(res.error);
      return null;
    },
    [refreshJobs]
  );

  const navigateLegacyTab = useCallback((tab: NavTab) => {
    const mapped = mapLegacyTabToShell(tab);
    setActiveRoute(mapped.route);
    if (mapped.settingsSection) {
      setSettingsSection(mapped.settingsSection);
    }
    if (tab === 'home') {
      setSelectedProject(null);
    }
  }, []);

  const handleOpenJobProject = useCallback(
    async (projectId: string) => {
      setActiveRoute('projects');
      const res = await commands.getProject(projectId).catch(() => null);
      if (res && res.status === 'ok' && res.data) {
        setSelectedProject(res.data);
        const relatedJob = jobs.find((j) => j.project_id === projectId && j.kind === 'generate');
        const relState = relatedJob ? (jobEvents[relatedJob.id]?.state ?? relatedJob.status) : null;
        if (relState === 'running' || relState === 'queued' || relState === 'interrupted') {
          setProjectViewMode('downloading');
        } else {
          setProjectViewMode(
            res.data.status === 'downloaded' || res.data.status === 'edited' ? 'editor' : 'range'
          );
        }
      }
    },
    [jobEvents, jobs]
  );

  const handleDismissCrash = async () => {
    const res = await commands.dismissCrashRecovery();
    if (res.status === 'ok') {
      setCrashStatus((prev) =>
        prev ? { ...prev, unclean_shutdown_detected: false, banner_dismissed: true } : prev
      );
    }
  };

  const handleQuickCopyCrashReport = async () => {
    const rep = await commands.generateDiagnosticsReport('', true);
    if (rep.status === 'ok') {
      await copyTextToClipboard(rep.data.preview_text).catch(() => undefined);
    }
  };

  const handleUseDefaultDataRoot = async () => {
    setIpcError(null);
    const res = await commands.useDefaultDataRoot();
    if (res.status === 'ok') {
      await loadInitialState();
    } else {
      setIpcError(res.error.message);
    }
  };

  const handleAcknowledgeFirstRunNotice = useCallback(async () => {
    setNoticeSaving(true);
    try {
      const res = await commands.updateSettings({
        language: null,
        speech_model_selection: null,
        dismiss_speech_downgrade: null,
        first_run_notice_accepted: true,
      });
      if (res.status === 'ok') {
        setSettings(res.data);
      } else {
        setSettings((prev) => (prev ? { ...prev, first_run_notice_accepted: true } : prev));
      }
      setShowNoticeFromSettings(false);
    } finally {
      setNoticeSaving(false);
    }
  }, []);

  const toggleSidebar = useCallback(() => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      writeSidebarCollapsed(next);
      return next;
    });
  }, []);

  const healthState: ComponentHealthState = prewarmSlowActive
    ? 'preparing'
    : !overview
      ? 'loading'
      : (() => {
          const required = overview.required_components;
          const readyNames = new Set(
            overview.diagnostics.components
              .filter((c) => Boolean(c.current_version) && c.active_source !== 'missing')
              .map((c) => c.component)
          );
          return required.length > 0 && required.every((name) => readyNames.has(name))
            ? 'ready'
            : 'warning';
        })();

  const activeJob =
    jobs.find((j) => {
      const st = jobEvents[j.id]?.state ?? j.status;
      return st === 'running' || st === 'queued';
    }) ?? null;
  const interruptedJob = !activeJob ? (jobs.find((j) => j.status === 'interrupted') ?? null) : null;
  const headerChipJob = activeJob ?? interruptedJob;
  const headerChipEvent = headerChipJob ? (jobEvents[headerChipJob.id] ?? null) : null;

  const activeJobIdRef = useRef<string | null>(null);
  activeJobIdRef.current = activeJob?.id ?? null;

  useEffect(() => {
    const hasTauri =
      typeof window !== 'undefined' &&
      typeof (window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__ !==
        'undefined';
    if (!hasTauri) return;

    let unlisten: (() => void) | null = null;
    try {
      const win = getCurrentWindow();
      win
        .onCloseRequested((ev) => {
          if (activeJobIdRef.current) {
            ev.preventDefault();
            setCloseConfirmOpen(true);
          }
        })
        .then((fn) => {
          unlisten = fn;
        })
        .catch(() => undefined);
    } catch {
      // Ignore in mocked browser environments without window API
    }
    return () => {
      if (unlisten) unlisten();
    };
  }, []);

  const handleConfirmCloseAndCancel = useCallback(async () => {
    setClosingApp(true);
    try {
      const runningId = activeJobIdRef.current;
      if (runningId) {
        await commands.cancelJob(runningId).catch(() => undefined);
      }
      await getCurrentWindow().destroy();
    } catch {
      setCloseConfirmOpen(false);
    } finally {
      setClosingApp(false);
    }
  }, []);

  const selectedProjectJob = selectedProject
    ? (jobs.find((j) => j.project_id === selectedProject.id) ?? null)
    : null;
  const selectedProjectJobEvent = selectedProjectJob
    ? (jobEvents[selectedProjectJob.id] ?? null)
    : null;

  const headerBreadcrumbs =
    activeRoute === 'projects' && selectedProject
      ? [
          t('nav.projects', undefined, locale),
          selectedProject.title || selectedProject.source_video_id,
          t(
            projectViewMode === 'editor'
              ? 'shell.breadcrumbEditor'
              : projectViewMode === 'downloading'
                ? 'shell.breadcrumbDownloading'
                : 'shell.breadcrumbRange',
            undefined,
            locale
          ),
        ]
      : undefined;

  const handleSelectRoute = useCallback((route: ShellRoute) => {
    setActiveRoute(route);
    if (route === 'projects') {
      setSelectedProject(null);
    }
  }, []);

  const handleNewProject = useCallback(() => {
    setActiveRoute('projects');
    setSelectedProject(null);
    queueMicrotask(() => {
      const input = document.querySelector<HTMLInputElement>('[data-testid="home-url-input"]');
      input?.focus();
    });
  }, []);

  const activeScopes = useMemo<CommandScope[]>(() => {
    const scopes: CommandScope[] = ['global'];
    if (paletteOpen || closeConfirmOpen) {
      scopes.push('modal');
    } else if (activeRoute === 'projects' && selectedProject && projectViewMode === 'range') {
      scopes.push('range');
    } else if (activeRoute === 'projects' && selectedProject && projectViewMode === 'editor') {
      scopes.push('editor');
    }
    return scopes;
  }, [activeRoute, closeConfirmOpen, paletteOpen, projectViewMode, selectedProject]);

  return (
    <ThemeProvider>
      <ToastProvider locale={locale}>
        <ExportToastBridge
          locale={locale}
          lastExportEvent={lastExportToast}
          onOpenClips={() => handleSelectRoute('clips')}
        />
        <DownloadToastBridge
          locale={locale}
          lastDownloadEvent={lastDownloadToast}
          onOpenDownload={(projectId) => void handleOpenJobProject(projectId)}
        />
        <CommandRegistryProvider activeScopes={activeScopes}>
          <GlobalCommandsBridge
            locale={locale}
            paletteOpen={paletteOpen}
            onSetPaletteOpen={setPaletteOpen}
            onSelectRoute={handleSelectRoute}
            onSelectSettingsSection={setSettingsSection}
            onNewProject={handleNewProject}
            onToggleSidebar={toggleSidebar}
          />
          <AppShell
            locale={locale}
            appInfo={appInfo}
            activeRoute={activeRoute}
            sidebarCollapsed={sidebarCollapsed}
            onToggleSidebar={toggleSidebar}
            onSelectRoute={handleSelectRoute}
            onOpenCommandPalette={() => {
              setPaletteOpen(true);
            }}
            onOpenComponentHealth={() => {
              setActiveRoute('settings');
              setSettingsSection('components');
            }}
            healthState={healthState}
            clipsBadgeCount={unseenClipsCount}
            headerBreadcrumbs={headerBreadcrumbs}
            headerChipJob={headerChipJob}
            headerChipEvent={headerChipEvent}
            onClickActivityChip={(projectId) => void handleOpenJobProject(projectId)}
            fullBleed={
              activeRoute === 'projects' &&
              Boolean(selectedProject) &&
              projectViewMode === 'editor'
            }
          >
            {/* Top Crash Recovery Banner */}
            {crashStatus?.unclean_shutdown_detected && !crashStatus.banner_dismissed && (
              <div
                data-testid="crash-recovery-banner"
                role="alert"
                className="bg-kw-warning-weak border border-kw-warning/45 rounded-kw-lg p-3.5 text-[13px] flex flex-wrap items-center justify-between gap-2 text-kw-text"
              >
                <span className="font-medium">{t('crash.bannerText', undefined, locale)}</span>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant="primary"
                    size="28"
                    onClick={() => void handleQuickCopyCrashReport()}
                  >
                    {t('crash.copyReport', undefined, locale)}
                  </Button>
                  <Button
                    variant="ghost"
                    size="28"
                    onClick={() => {
                      setActiveRoute('settings');
                      setSettingsSection('diagnostics');
                    }}
                  >
                    {t('crash.openDiagnostics', undefined, locale)}
                  </Button>
                  <Button variant="secondary" size="28" onClick={() => void handleDismissCrash()}>
                    {t('crash.dismiss', undefined, locale)}
                  </Button>
                </div>
              </div>
            )}

            {/* Actionable screen when bootstrap.json points to an absent/unreachable drive */}
            {wsStatus && !wsStatus.is_initialized && wsStatus.configured_root_unreachable && (
              <div
                data-testid="unreachable-dataroot-screen"
                role="alert"
                className="bg-kw-warning-weak border border-kw-warning/45 rounded-kw-lg p-5 space-y-3 text-[13px] text-kw-text"
              >
                <h2 className="text-[16px] font-semibold text-kw-warning">
                  {t('dataroot.unreachableTitle', undefined, locale)}
                </h2>
                <p className="text-kw-text leading-5">
                  {t(
                    'dataroot.unreachableBody',
                    { path: wsStatus.unreachable_root_redacted ?? '(unknown)' },
                    locale
                  )}
                </p>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <Button
                    variant="primary"
                    size="32"
                    onClick={() => void handleUseDefaultDataRoot()}
                  >
                    {t('dataroot.useDefault', undefined, locale)}
                  </Button>
                  <Button variant="secondary" size="32" onClick={() => void loadInitialState()}>
                    {t('components.retry', undefined, locale)}
                  </Button>
                </div>
              </div>
            )}

            {/* Shared Banner for Workspace Init or IPC failure */}
            {wsStatus && !wsStatus.is_initialized && !wsStatus.configured_root_unreachable && (
              <Banner
                testId="workspace-error-banner"
                locale={locale}
                error={{
                  code: wsStatus.error_code ?? 'E_APP_INIT_FAILED',
                  message:
                    wsStatus.error_message ?? t('err.E_APP_INIT_FAILED.body', undefined, locale),
                  redactedDetail: wsStatus.error_message ?? undefined,
                  actions: [
                    {
                      label: t('components.retry', undefined, locale),
                      variant: 'primary',
                      onClick: () => void loadInitialState(),
                    },
                  ],
                }}
                onOpenDiagnostics={() => navigateLegacyTab('diagnostics')}
              />
            )}

            {ipcError && (
              <Banner
                locale={locale}
                error={{
                  code: 'E_UNKNOWN',
                  message: ipcError,
                  redactedDetail: ipcError,
                  actions: [
                    {
                      label: t('components.retry', undefined, locale),
                      onClick: () => {
                        setIpcError(null);
                        void loadInitialState();
                      },
                    },
                  ],
                }}
                onOpenDiagnostics={() => navigateLegacyTab('diagnostics')}
              />
            )}

            <WebViewErrorBoundary
              locale={locale}
              onOpenDiagnostics={() => navigateLegacyTab('diagnostics')}
            >
              {activeRoute === 'projects' && !selectedProject && (
                <HomeView
                  locale={locale}
                  overview={overview}
                  settings={settings}
                  workspaceRoot={wsStatus?.root ?? null}
                  jobs={jobs}
                  onNavigate={navigateLegacyTab}
                  onOpenProject={(proj) => {
                    setJobActionError(null);
                    setSelectedProject(proj);
                    setProjectViewMode(
                      proj.status === 'downloaded' || proj.status === 'edited' ? 'editor' : 'range'
                    );
                  }}
                  onOpenDownloading={(proj) => {
                    setJobActionError(null);
                    setSelectedProject(proj);
                    setProjectViewMode('downloading');
                  }}
                  onRetryJob={async (jobId) => {
                    await handleRetryJob(jobId);
                  }}
                />
              )}
              {activeRoute === 'projects' && selectedProject && projectViewMode === 'range' && (
                <RangePickerView
                  locale={locale}
                  project={selectedProject}
                  previewConfig={previewConfig}
                  onBackHome={() => {
                    setJobActionError(null);
                    setSelectedProject(null);
                    setProjectViewMode('range');
                  }}
                  onOpenDiagnostics={() => navigateLegacyTab('diagnostics')}
                  onProjectUpdated={(updated) => setSelectedProject(updated)}
                  onStartGenerate={handleStartGenerate}
                  onNavigateDownloading={(updatedProj) => {
                    setSelectedProject(updatedProj);
                    setProjectViewMode('downloading');
                  }}
                />
              )}
              {activeRoute === 'projects' &&
                selectedProject &&
                projectViewMode === 'downloading' && (
                  <DownloadProgressView
                    locale={locale}
                    project={selectedProject}
                    job={selectedProjectJob}
                    liveEvent={selectedProjectJobEvent}
                    busyError={jobActionError}
                    onCancelJob={handleCancelJob}
                    onRetryJob={handleRetryJob}
                    onOpenEditor={() => setProjectViewMode('editor')}
                    onPickAnotherRange={() => setProjectViewMode('range')}
                    onNavigateRepair={() => navigateLegacyTab('components')}
                    onNavigateDiagnostics={() => navigateLegacyTab('diagnostics')}
                  />
                )}
              {activeRoute === 'projects' && selectedProject && projectViewMode === 'editor' && (
                <EditorView
                  locale={locale}
                  project={selectedProject}
                  workspaceRoot={wsStatus?.root ?? null}
                  onBackHome={() => {
                    setJobActionError(null);
                    setSelectedProject(null);
                    setProjectViewMode('range');
                  }}
                  onChangeRange={(updated) => {
                    if (updated) setSelectedProject(updated);
                    setProjectViewMode('range');
                  }}
                  onOpenDiagnostics={() => navigateLegacyTab('diagnostics')}
                  onOpenClips={() => handleSelectRoute('clips')}
                  onProjectUpdated={(updated) => setSelectedProject(updated)}
                  onStartGenerate={handleStartGenerate}
                />
              )}
              {activeRoute === 'clips' && (
                <ClipsLibraryView
                  locale={locale}
                  workspaceRoot={wsStatus?.root ?? null}
                  onGoProjects={() => navigateLegacyTab('home')}
                  onSeenUpdated={setUnseenClipsCount}
                />
              )}
              {activeRoute === 'templates' && (
                <PlaceholderEmptyView
                  kind="templates"
                  locale={locale}
                  onGoProjects={() => navigateLegacyTab('home')}
                />
              )}
              {activeRoute === 'settings' && (
                <SettingsShellView
                  locale={locale}
                  section={settingsSection}
                  onSelectSection={setSettingsSection}
                  settings={settings}
                  overview={overview}
                  crashStatus={crashStatus}
                  onSettingsUpdated={setSettings}
                  onRefreshOverview={refreshOverview}
                  onDismissCrashBanner={handleDismissCrash}
                  onOpenFirstRunNotice={() => setShowNoticeFromSettings(true)}
                />
              )}
              {import.meta.env.DEV && activeRoute === 'gallery' && LazyGalleryView && (
                <Suspense fallback={<Skeleton className="h-64 w-full" />}>
                  <LazyGalleryView
                    locale={locale}
                    onBackProjects={() => setActiveRoute('projects')}
                  />
                </Suspense>
              )}
            </WebViewErrorBoundary>

            {(showNoticeFromSettings ||
              (settings !== null && !settings.first_run_notice_accepted)) && (
              <FirstRunNoticeModal
                locale={locale}
                isFirstRunBlocking={settings !== null && !settings.first_run_notice_accepted}
                isSaving={noticeSaving}
                onAcknowledge={handleAcknowledgeFirstRunNotice}
                onClose={() => setShowNoticeFromSettings(false)}
              />
            )}

            <Dialog
              open={closeConfirmOpen}
              onClose={() => setCloseConfirmOpen(false)}
              locale={locale}
              data-testid="close-confirm-job-dialog"
              title={t('closeGuard.title', undefined, locale)}
              description={t('closeGuard.body', undefined, locale)}
              footer={
                <>
                  <Button variant="secondary" size="32" onClick={() => setCloseConfirmOpen(false)}>
                    {t('closeGuard.stay', undefined, locale)}
                  </Button>
                  <Button
                    variant="danger"
                    size="32"
                    loading={closingApp}
                    data-testid="close-confirm-cancel-btn"
                    onClick={() => void handleConfirmCloseAndCancel()}
                  >
                    {t('closeGuard.closeAndCancel', undefined, locale)}
                  </Button>
                </>
              }
            >
              <span className="text-[12px] text-kw-text-muted">
                {activeJob ? activeJob.stage : ''}
              </span>
            </Dialog>

            {/* Debug Panel stays strictly debug-only behind import.meta.env.DEV */}
            {import.meta.env.DEV &&
              !(
                activeRoute === 'projects' &&
                Boolean(selectedProject) &&
                projectViewMode === 'editor'
              ) && (
                <details className="mt-6 bg-kw-surface border border-kw-border rounded-kw-lg p-4">
                  <summary className="cursor-pointer text-[12px] font-mono text-kw-text-muted">
                    Developer Debug Panel (DEV only)
                  </summary>
                  <div className="mt-3">{import.meta.env.DEV && <DevPanel />}</div>
                </details>
              )}
          </AppShell>
        </CommandRegistryProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
export default App;
