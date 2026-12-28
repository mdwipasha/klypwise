import type { NavTab } from '../components/HomeView';

export type ShellRoute = 'projects' | 'clips' | 'templates' | 'settings' | 'gallery';
export type SettingsSection = 'general' | 'components' | 'diagnostics' | 'about';

export const SIDEBAR_COLLAPSED_STORAGE_KEY = 'klypwise.shell.sidebarCollapsed';

export function readSidebarCollapsed(): boolean {
  try {
    return window.localStorage.getItem(SIDEBAR_COLLAPSED_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function writeSidebarCollapsed(collapsed: boolean): void {
  try {
    window.localStorage.setItem(SIDEBAR_COLLAPSED_STORAGE_KEY, collapsed ? '1' : '0');
  } catch {
    // Ignore storage unavailability cleanly
  }
}

export function mapLegacyTabToShell(tab: NavTab): {
  route: ShellRoute;
  settingsSection?: SettingsSection;
} {
  switch (tab) {
    case 'home':
      return { route: 'projects' };
    case 'components':
      return { route: 'settings', settingsSection: 'components' };
    case 'diagnostics':
      return { route: 'settings', settingsSection: 'diagnostics' };
    case 'about':
      return { route: 'settings', settingsSection: 'about' };
    case 'settings':
      return { route: 'settings', settingsSection: 'general' };
  }
}
