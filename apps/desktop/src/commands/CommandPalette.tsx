import { SupportedLocale, t } from '@klypwise/i18n';
import { Search, X } from 'lucide-react';
import { KeyboardEvent as ReactKeyboardEvent, useEffect, useMemo, useRef, useState } from 'react';
import { Kbd } from '../ui';
import {
  CommandGroup,
  formatShortcutDisplay,
  fuzzyFilterCommands,
  RegisteredCommand,
} from './shortcutRegistry';

export interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  commands: readonly RegisteredCommand[];
  locale: SupportedLocale;
}

const GROUP_ORDER: readonly CommandGroup[] = ['navigation', 'actions', 'range', 'editor'];

export function CommandPalette({ open, onClose, commands, locale }: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const filtered = useMemo(() => fuzzyFilterCommands(commands, query), [commands, query]);

  // Group in canonical order and flatten displayed list for arrow-key indexing
  const { grouped, flatList } = useMemo(() => {
    const groups: Array<{ group: CommandGroup; label: string; items: RegisteredCommand[] }> = [];
    const flat: RegisteredCommand[] = [];

    for (const group of GROUP_ORDER) {
      const items = filtered.filter((cmd) => cmd.group === group);
      if (items.length === 0) continue;
      const label =
        group === 'navigation'
          ? t('palette.groupNavigation', undefined, locale)
          : group === 'actions'
            ? t('palette.groupActions', undefined, locale)
            : group === 'range'
              ? t('palette.groupRange', undefined, locale)
              : t('palette.groupEditor', undefined, locale);
      groups.push({ group, label, items });
      flat.push(...items);
    }

    return { grouped: groups, flatList: flat };
  }, [filtered, locale]);

  useEffect(() => {
    if (open) {
      previousFocusRef.current = document.activeElement as HTMLElement | null;
      setQuery('');
      setActiveIndex(0);
      queueMicrotask(() => {
        inputRef.current?.focus();
      });
    } else if (previousFocusRef.current && typeof previousFocusRef.current.focus === 'function') {
      previousFocusRef.current.focus();
      previousFocusRef.current = null;
    }
  }, [open]);

  useEffect(() => {
    if (activeIndex >= flatList.length) {
      setActiveIndex(Math.max(0, flatList.length - 1));
    }
  }, [activeIndex, flatList.length]);

  if (!open) return null;

  const executeCommand = (cmd: RegisteredCommand) => {
    onClose();
    void cmd.run();
  };

  const handleKeyDown = (ev: ReactKeyboardEvent<HTMLDivElement>) => {
    if (ev.key === 'Escape') {
      ev.preventDefault();
      ev.stopPropagation();
      onClose();
      return;
    }
    if (ev.key === 'ArrowDown') {
      ev.preventDefault();
      if (flatList.length === 0) return;
      setActiveIndex((prev) => (prev + 1) % flatList.length);
      return;
    }
    if (ev.key === 'ArrowUp') {
      ev.preventDefault();
      if (flatList.length === 0) return;
      setActiveIndex((prev) => (prev - 1 + flatList.length) % flatList.length);
      return;
    }
    if (ev.key === 'Enter') {
      const active = flatList[activeIndex];
      if (active) {
        ev.preventDefault();
        executeCommand(active);
      }
    }
  };

  const activeCommand = flatList[activeIndex] ?? null;

  return (
    <div
      data-testid="command-palette-backdrop"
      className="fixed inset-0 z-50 flex items-start justify-center bg-kw-bg/75 backdrop-blur-[1px] pt-[12vh] px-4"
      onMouseDown={(ev) => {
        if (ev.target === ev.currentTarget) onClose();
      }}
      onKeyDown={handleKeyDown}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('palette.title', undefined, locale)}
        data-testid="command-palette"
        className="w-full max-w-[540px] rounded-kw-lg bg-kw-surface border border-kw-border-strong shadow-2xl overflow-hidden flex flex-col"
      >
        {/* Search bar */}
        <div className="flex items-center gap-2.5 px-3.5 py-3 border-b border-kw-border-subtle">
          <Search size={16} strokeWidth={1.5} className="text-kw-text-muted shrink-0" />
          <input
            ref={inputRef}
            data-testid="command-palette-input"
            type="text"
            value={query}
            onChange={(ev) => {
              setQuery(ev.target.value);
              setActiveIndex(0);
            }}
            placeholder={t('palette.searchPlaceholder', undefined, locale)}
            aria-label={t('palette.searchPlaceholder', undefined, locale)}
            aria-controls="command-palette-list"
            aria-activedescendant={activeCommand ? `palette-item-${activeCommand.id}` : undefined}
            className="flex-1 min-w-0 bg-transparent text-[13px] leading-5 text-kw-text placeholder:text-kw-text-muted focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label={t('ui.close', undefined, locale)}
            className="h-6 w-6 inline-flex items-center justify-center rounded-kw-sm text-kw-text-muted hover:text-kw-text hover:bg-kw-raised transition-colors duration-kw-fast"
          >
            <X size={14} strokeWidth={1.5} />
          </button>
        </div>

        {/* Command list */}
        <div
          id="command-palette-list"
          role="listbox"
          aria-label={t('palette.title', undefined, locale)}
          className="max-h-[340px] overflow-y-auto py-2 px-2 space-y-2"
        >
          {grouped.length === 0 ? (
            <div
              data-testid="command-palette-empty"
              className="px-3 py-6 text-center text-[13px] text-kw-text-muted"
            >
              {t('palette.noResults', undefined, locale)}
            </div>
          ) : (
            grouped.map((section) => (
              <div key={section.group} className="space-y-0.5">
                <div className="px-2.5 py-1 text-[11px] font-medium uppercase tracking-wider text-kw-text-muted">
                  {section.label}
                </div>
                {section.items.map((cmd) => {
                  const idx = flatList.indexOf(cmd);
                  const isActive = idx === activeIndex;
                  const firstShortcut = cmd.shortcuts?.[0];
                  return (
                    <button
                      key={cmd.id}
                      id={`palette-item-${cmd.id}`}
                      role="option"
                      aria-selected={isActive}
                      type="button"
                      data-testid={`palette-item-${cmd.id}`}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => executeCommand(cmd)}
                      className={[
                        'w-full flex items-center justify-between gap-3 px-2.5 py-2 rounded-kw-md text-left text-[13px] leading-5 transition-colors duration-kw-fast',
                        isActive
                          ? 'bg-kw-raised text-kw-text border-l-2 border-kw-accent pl-2'
                          : 'text-kw-text-muted hover:bg-kw-raised/60 hover:text-kw-text',
                      ].join(' ')}
                    >
                      <span className="truncate">{cmd.title}</span>
                      {firstShortcut && (
                        <Kbd className="shrink-0">{formatShortcutDisplay(firstShortcut)}</Kbd>
                      )}
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>

        {/* Footer hint */}
        <div className="px-3.5 py-2 border-t border-kw-border-subtle bg-kw-sidebar/60 text-[11px] text-kw-text-muted">
          {t('palette.hintNavigate', undefined, locale)}
        </div>
      </div>
    </div>
  );
}
