import { SupportedLocale, t } from '@klypwise/i18n';
import {
  Film,
  FolderKanban,
  LayoutGrid,
  LayoutTemplate,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings,
} from 'lucide-react';
import { IconButton, Kbd, Logo } from '../ui';
import { ShellRoute } from './routes';

export type ComponentHealthState = 'ready' | 'warning' | 'loading' | 'preparing';

export interface SidebarProps {
  locale: SupportedLocale;
  activeRoute: ShellRoute;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onSelectRoute: (route: ShellRoute) => void;
  onOpenCommandPalette: () => void;
  onOpenComponentHealth: () => void;
  healthState: ComponentHealthState;
  clipsBadgeCount?: number;
}

export function Sidebar({
  locale,
  activeRoute,
  collapsed,
  onToggleCollapse,
  onSelectRoute,
  onOpenCommandPalette,
  onOpenComponentHealth,
  healthState,
  clipsBadgeCount = 0,
}: SidebarProps) {
  const navItems: Array<{ id: Exclude<ShellRoute, 'gallery'>; label: string; icon: JSX.Element }> =
    [
      {
        id: 'projects',
        label: t('nav.projects', undefined, locale),
        icon: <FolderKanban size={16} strokeWidth={1.5} />,
      },
      {
        id: 'clips',
        label: t('nav.clips', undefined, locale),
        icon: <Film size={16} strokeWidth={1.5} />,
      },
      {
        id: 'templates',
        label: t('nav.templates', undefined, locale),
        icon: <LayoutTemplate size={16} strokeWidth={1.5} />,
      },
      {
        id: 'settings',
        label: t('nav.settings', undefined, locale),
        icon: <Settings size={16} strokeWidth={1.5} />,
      },
    ];

  const healthLabel =
    healthState === 'preparing'
      ? t('shell.healthPreparing', undefined, locale)
      : healthState === 'ready'
        ? t('shell.healthReady', undefined, locale)
        : healthState === 'warning'
          ? t('shell.healthIssue', undefined, locale)
          : t('shell.healthLoading', undefined, locale);

  const healthDotClass =
    healthState === 'ready'
      ? 'bg-kw-accent'
      : healthState === 'warning'
        ? 'bg-kw-warning'
        : healthState === 'preparing'
          ? 'bg-kw-info'
          : 'bg-kw-text-muted';

  return (
    <aside
      data-testid="app-sidebar"
      data-collapsed={collapsed ? 'true' : 'false'}
      className={[
        'shrink-0 h-full bg-kw-sidebar border-r border-kw-border-subtle flex flex-col',
        'transition-[width] duration-kw-panel ease-kw select-none',
        collapsed ? 'w-kw-sidebar-collapsed' : 'w-kw-sidebar',
      ].join(' ')}
    >
      {/* Top Brand Header + Collapse Toggle */}
      <div
        className={[
          'flex items-center h-kw-header px-3 shrink-0',
          collapsed ? 'justify-center' : 'justify-between gap-2',
        ].join(' ')}
      >
        {!collapsed && <Logo variant="mark" size={22} showWordmark locale={locale} />}
        <IconButton
          data-testid="sidebar-collapse-toggle"
          label={
            collapsed
              ? t('shell.expandSidebar', undefined, locale)
              : t('shell.collapseSidebar', undefined, locale)
          }
          size="28"
          variant="ghost"
          icon={
            collapsed ? (
              <PanelLeftOpen size={16} strokeWidth={1.5} />
            ) : (
              <PanelLeftClose size={16} strokeWidth={1.5} />
            )
          }
          onClick={onToggleCollapse}
        />
      </div>

      {/* Command Palette Trigger */}
      <div className="px-2.5 pb-2">
        <button
          type="button"
          data-testid="sidebar-command-trigger"
          aria-label={`${t('shell.commandTrigger', undefined, locale)} (${t('shell.commandShortcut', undefined, locale)})`}
          title={
            collapsed
              ? `${t('shell.commandTrigger', undefined, locale)} (${t('shell.commandShortcut', undefined, locale)})`
              : undefined
          }
          onClick={onOpenCommandPalette}
          className={[
            'w-full h-8 min-h-[28px] flex items-center rounded-kw-md bg-kw-bg border border-kw-border',
            'text-[12px] leading-4 text-kw-text-muted hover:border-kw-text-muted hover:text-kw-text',
            'transition-colors duration-kw-fast ease-kw focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-kw-accent',
            collapsed ? 'justify-center px-0' : 'justify-between gap-2 px-2.5',
          ].join(' ')}
        >
          <span className="inline-flex items-center gap-2 min-w-0">
            <Search size={14} strokeWidth={1.5} aria-hidden="true" className="shrink-0" />
            {!collapsed && (
              <span className="truncate">{t('shell.commandTrigger', undefined, locale)}</span>
            )}
          </span>
          {!collapsed && (
            <Kbd className="text-[10px] py-0 shrink-0">
              {t('shell.commandShortcut', undefined, locale)}
            </Kbd>
          )}
        </button>
      </div>

      {/* Main Navigation */}
      <nav
        aria-label={t('nav.mainAria', undefined, locale)}
        className="flex-1 px-2.5 py-1 space-y-1 overflow-y-auto"
      >
        {navItems.map((item) => {
          const active = activeRoute === item.id;
          return (
            <button
              key={item.id}
              type="button"
              data-testid={`nav-${item.id}`}
              aria-current={active ? 'page' : undefined}
              title={collapsed ? item.label : undefined}
              aria-label={collapsed ? item.label : undefined}
              onClick={() => onSelectRoute(item.id)}
              className={[
                'w-full h-8 min-h-[28px] flex items-center rounded-kw-md text-[13px] leading-5 font-medium',
                'transition-colors duration-kw-fast ease-kw focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-kw-accent',
                collapsed ? 'justify-center px-0' : 'gap-2.5 px-2.5',
                active
                  ? 'bg-kw-raised text-kw-text'
                  : 'text-kw-text-muted hover:bg-kw-raised/60 hover:text-kw-text',
              ].join(' ')}
            >
              <span
                aria-hidden="true"
                className={`shrink-0 inline-flex items-center ${
                  active ? 'text-kw-text' : 'text-kw-text-muted'
                }`}
              >
                {item.icon}
              </span>
              {!collapsed && <span className="truncate flex-1 text-left">{item.label}</span>}
              {!collapsed && item.id === 'clips' && clipsBadgeCount > 0 && (
                <span
                  data-testid="sidebar-clips-badge"
                  className="px-1.5 py-0.5 rounded-kw-sm bg-kw-accent-weak text-kw-accent font-mono kw-tnum text-[10px] leading-3"
                >
                  {clipsBadgeCount > 99 ? '99+' : clipsBadgeCount}
                </span>
              )}
            </button>
          );
        })}

        {/* Strict debug-only Component Gallery entry */}
        {import.meta.env.DEV && (
          <button
            type="button"
            data-testid="nav-gallery"
            aria-current={activeRoute === 'gallery' ? 'page' : undefined}
            title={collapsed ? 'Component Gallery (DEV)' : undefined}
            aria-label={collapsed ? 'Component Gallery (DEV)' : undefined}
            onClick={() => onSelectRoute('gallery')}
            className={[
              'w-full h-8 min-h-[28px] flex items-center rounded-kw-md text-[13px] leading-5 font-medium',
              'transition-colors duration-kw-fast ease-kw focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-kw-accent',
              collapsed ? 'justify-center px-0' : 'gap-2.5 px-2.5',
              activeRoute === 'gallery'
                ? 'bg-kw-raised text-kw-accent'
                : 'text-kw-text-muted hover:bg-kw-raised/60 hover:text-kw-text',
            ].join(' ')}
          >
            <span aria-hidden="true" className="shrink-0 inline-flex items-center">
              <LayoutGrid size={16} strokeWidth={1.5} />
            </span>
            {!collapsed && <span className="truncate">Galeri UI (DEV)</span>}
          </button>
        )}
      </nav>

      {/* Bottom Component Health Indicator */}
      <div className="px-2.5 py-3 border-t border-kw-border-subtle shrink-0">
        <button
          type="button"
          data-testid="sidebar-health-indicator"
          aria-label={healthLabel}
          title={collapsed ? healthLabel : undefined}
          onClick={onOpenComponentHealth}
          className={[
            'w-full h-7 min-h-[28px] flex items-center rounded-kw-sm text-[12px] leading-4 text-kw-text-muted hover:text-kw-text hover:bg-kw-raised/60',
            'transition-colors duration-kw-fast ease-kw focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-kw-accent',
            collapsed ? 'justify-center px-0' : 'gap-2 px-2',
          ].join(' ')}
        >
          <span
            aria-hidden="true"
            className={`w-2 h-2 rounded-kw-full shrink-0 ${healthDotClass}`}
          />
          {!collapsed && <span className="truncate">{healthLabel}</span>}
        </button>
      </div>
    </aside>
  );
}
