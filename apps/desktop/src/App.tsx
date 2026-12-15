import { SupportedLocale, t } from '@klypwise/i18n';
import { useCallback, useEffect, useState } from 'react';
import { DevPanel } from './components/DevPanel';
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
import { Banner, Button, EmptyState, ThemeProvider, ToastProvider } from './ui';
import { copyTextToClipboard } from './utils/format';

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

export function App() {
  const [activeRoute, setActiveRoute] = useState<ShellRoute>('projects');
  const [settingsSection, setSettingsSection] = useState<SettingsSection>('general');
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(readSidebarCollapsed);
  const [selectedProject, setSelectedProject] = useState<ProjectRecord | null>(null);
  const [projectViewMode, setProjectViewMode] = useState<'range' | 'editor'>('range');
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
  }, [refreshJobs, selectedProject?.id]);

  const handleStartGenerate = useCallback(
    async (projectId: string): Promise<JobRecord | null> => {
      setJobActionError(null);
      const res = await commands.startGenerateJob(projectId);
      if (res.status === 'ok') {
        await refreshJobs();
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

  const handleOpenJobProject = useCallback(async (projectId: string) => {
    setActiveRoute('projects');
    const res = await commands.getProject(projectId).catch(() => null);
    if (res && res.status === 'ok' && res.data) {
      setSelectedProject(res.data);
      setProjectViewMode(
        res.data.status === 'downloaded' || res.data.status === 'edited' ? 'editor' : 'range'
      );
    }
  }, []);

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

  const healthState: ComponentHealthState = !overview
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
            projectViewMode === 'editor' ? 'shell.breadcrumbEditor' : 'shell.breadcrumbRange',
            undefined,
            locale
          ),
        ]
      : undefined;

  return (
    <ThemeProvider>
      <ToastProvider locale={locale}>
        <AppShell
          locale={locale}
          appInfo={appInfo}
          activeRoute={activeRoute}
          sidebarCollapsed={sidebarCollapsed}
          onToggleSidebar={toggleSidebar}
          onSelectRoute={(route) => {
            setActiveRoute(route);
            if (route === 'projects') {
              setSelectedProject(null);
            }
          }}
          onOpenCommandPalette={() => {
            setActiveRoute('projects');
          }}
          onOpenComponentHealth={() => {
            setActiveRoute('settings');
            setSettingsSection('components');
          }}
          healthState={healthState}
          headerBreadcrumbs={headerBreadcrumbs}
          headerChipJob={headerChipJob}
          headerChipEvent={headerChipEvent}
          onClickActivityChip={(projectId) => void handleOpenJobProject(projectId)}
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
                <Button variant="primary" size="32" onClick={() => void handleUseDefaultDataRoot()}>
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
                jobs={jobs}
                onNavigate={navigateLegacyTab}
                onOpenProject={(proj) => {
                  setJobActionError(null);
                  setSelectedProject(proj);
                  setProjectViewMode(
                    proj.status === 'downloaded' || proj.status === 'edited' ? 'editor' : 'range'
                  );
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
                projectJob={selectedProjectJob}
                projectJobEvent={selectedProjectJobEvent}
                busyJobError={jobActionError}
                onBackHome={() => {
                  setJobActionError(null);
                  setSelectedProject(null);
                  setProjectViewMode('range');
                }}
                onOpenDiagnostics={() => navigateLegacyTab('diagnostics')}
                onOpenComponents={() => navigateLegacyTab('components')}
                onProjectUpdated={(updated) => setSelectedProject(updated)}
                onStartGenerate={handleStartGenerate}
                onCancelJob={handleCancelJob}
                onRetryJob={handleRetryJob}
                onOpenEditor={() => setProjectViewMode('editor')}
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
                onProjectUpdated={(updated) => setSelectedProject(updated)}
                onStartGenerate={handleStartGenerate}
              />
            )}
            {activeRoute === 'clips' && (
              <PlaceholderEmptyView
                kind="clips"
                locale={locale}
                onGoProjects={() => navigateLegacyTab('home')}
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
            {import.meta.env.DEV && activeRoute === 'gallery' && (
              <EmptyState
                title="Galeri Komponen UI (DEV)"
                description="Semua primitif desain akan ditampilkan di sini."
                actionLabel="Kembali"
                onAction={() => setActiveRoute('projects')}
              />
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

          {/* Debug Panel stays strictly debug-only behind import.meta.env.DEV */}
          {import.meta.env.DEV && (
            <details className="mt-6 bg-kw-surface border border-kw-border rounded-kw-lg p-4">
              <summary className="cursor-pointer text-[12px] font-mono text-kw-text-muted">
                Developer Debug Panel (DEV only)
              </summary>
              <div className="mt-3">{import.meta.env.DEV && <DevPanel />}</div>
            </details>
          )}
        </AppShell>
      </ToastProvider>
    </ThemeProvider>
  );
}
export default App;
