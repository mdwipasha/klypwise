import { SupportedLocale, t } from '@klypwise/i18n';
import { AboutView } from '../components/AboutView';
import { ComponentsView } from '../components/ComponentsView';
import { DiagnosticsView } from '../components/DiagnosticsView';
import { SettingsView } from '../components/SettingsView';
import { ComponentsOverview, CrashRecoveryStatus, SettingsOverview } from '../ipc/bindings';
import { SegmentedControl } from '../ui';
import { SettingsSection } from './routes';

export interface SettingsShellViewProps {
  locale: SupportedLocale;
  section: SettingsSection;
  onSelectSection: (section: SettingsSection) => void;
  settings: SettingsOverview | null;
  overview: ComponentsOverview | null;
  crashStatus: CrashRecoveryStatus | null;
  onSettingsUpdated: (next: SettingsOverview) => void;
  onRefreshOverview: (overrideUrl?: string | null) => Promise<void>;
  onDismissCrashBanner: () => Promise<void>;
  onOpenFirstRunNotice: () => void;
}

export function SettingsShellView({
  locale,
  section,
  onSelectSection,
  settings,
  overview,
  crashStatus,
  onSettingsUpdated,
  onRefreshOverview,
  onDismissCrashBanner,
  onOpenFirstRunNotice,
}: SettingsShellViewProps) {
  const sectionTabs = [
    {
      id: 'general',
      label: t('nav.settingsGeneral', undefined, locale),
      testId: 'settings-tab-general',
    },
    {
      id: 'components',
      label: t('nav.components', undefined, locale),
      testId: 'settings-tab-components',
    },
    {
      id: 'diagnostics',
      label: t('nav.diagnostics', undefined, locale),
      testId: 'settings-tab-diagnostics',
    },
    {
      id: 'about',
      label: t('nav.about', undefined, locale),
      testId: 'settings-tab-about',
    },
  ];

  return (
    <div data-testid="settings-shell-view" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          ariaLabel={t('nav.settingsSectionsAria', undefined, locale)}
          value={section}
          onChange={(id) => onSelectSection(id as SettingsSection)}
          items={sectionTabs}
        />
      </div>

      {section === 'general' && (
        <SettingsView
          locale={locale}
          settings={settings}
          onUpdated={onSettingsUpdated}
          onOpenDiagnostics={() => onSelectSection('diagnostics')}
          onOpenFirstRunNotice={onOpenFirstRunNotice}
        />
      )}

      {section === 'components' && (
        <ComponentsView
          locale={locale}
          overview={overview}
          onRefreshOverview={onRefreshOverview}
          onOpenDiagnostics={() => onSelectSection('diagnostics')}
        />
      )}

      {section === 'diagnostics' && (
        <DiagnosticsView
          locale={locale}
          crashStatus={crashStatus}
          onDismissCrashBanner={onDismissCrashBanner}
          onNavigateToDiagnostics={() => onSelectSection('diagnostics')}
        />
      )}

      {section === 'about' && <AboutView locale={locale} />}
    </div>
  );
}
