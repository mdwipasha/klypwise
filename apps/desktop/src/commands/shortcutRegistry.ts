import {
  createContext,
  createElement,
  ReactNode,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

export type CommandScope = 'modal' | 'range' | 'editor' | 'global';
export type CommandGroup = 'navigation' | 'actions' | 'range' | 'editor';

export interface ShortcutSpec {
  /**
   * Key combination in normalized-compatible syntax, e.g. 'Mod+K', 'Ctrl+Shift+Z',
   * 'Shift+ArrowLeft', 'Space', 'I', 'Home'.
   * `Mod` matches Ctrl on Windows/Linux and Cmd/Ctrl cleanly.
   */
  combo: string;
  /** Optional display string shown inside `<Kbd>` pills in the palette. */
  display?: string;
  /** Allow firing even when focus is inside an input/textarea/select/contentEditable. */
  allowInInput?: boolean;
}

export interface RegisteredCommand {
  id: string;
  title: string;
  group: CommandGroup;
  scope: CommandScope;
  keywords?: string[];
  shortcuts?: ShortcutSpec[];
  enabled?: boolean;
  /** Keep keyboard shortcut active even while hiding command from Ctrl+K list. */
  hiddenInPalette?: boolean;
  run: () => void | Promise<void>;
}

export interface ShortcutConflict {
  combo: string;
  scope: CommandScope;
  commandIds: [string, string];
}

const SCOPE_PRIORITY: readonly CommandScope[] = ['modal', 'range', 'editor', 'global'];

const MODIFIER_ALIASES: Record<string, 'Mod' | 'Alt' | 'Shift'> = {
  ctrl: 'Mod',
  control: 'Mod',
  cmd: 'Mod',
  meta: 'Mod',
  mod: 'Mod',
  alt: 'Alt',
  option: 'Alt',
  shift: 'Shift',
};

function normalizeKeyToken(rawKey: string, code?: string): string | null {
  if (
    code === 'Space' ||
    rawKey === ' ' ||
    rawKey.toLowerCase() === 'space' ||
    rawKey === 'Spacebar'
  ) {
    return 'Space';
  }
  const trimmed = rawKey.trim();
  if (!trimmed) return null;
  // Ignore bare modifier presses
  if (['Control', 'Shift', 'Alt', 'Meta', 'OS'].includes(trimmed)) {
    return null;
  }
  if (code === 'BracketLeft' || rawKey === '[' || rawKey === '{') {
    return '[';
  }
  if (code === 'BracketRight' || rawKey === ']' || rawKey === '}') {
    return ']';
  }
  if (trimmed.length === 1) {
    return trimmed.toUpperCase();
  }
  // Canonicalize common key names case-insensitively while preserving ArrowLeft/Home/End/Escape
  const lower = trimmed.toLowerCase();
  switch (lower) {
    case 'esc':
    case 'escape':
      return 'Escape';
    case 'arrowleft':
      return 'ArrowLeft';
    case 'arrowright':
      return 'ArrowRight';
    case 'arrowup':
      return 'ArrowUp';
    case 'arrowdown':
      return 'ArrowDown';
    case 'home':
      return 'Home';
    case 'end':
      return 'End';
    case 'enter':
      return 'Enter';
    default:
      return trimmed;
  }
}

function formatNormalizedTokens(
  hasMod: boolean,
  hasAlt: boolean,
  hasShift: boolean,
  keyToken: string
): string {
  const parts: string[] = [];
  if (hasMod) parts.push('Mod');
  if (hasAlt) parts.push('Alt');
  if (hasShift) parts.push('Shift');
  parts.push(keyToken);
  return parts.join('+');
}

/**
 * Normalize a declarative shortcut combo string into canonical form (`Mod+Alt+Shift+Key`).
 */
export function normalizeShortcutCombo(combo: string): string {
  const parts = combo
    .split('+')
    .map((p) => p.trim())
    .filter(Boolean);
  let hasMod = false;
  let hasAlt = false;
  let hasShift = false;
  let keyToken: string | null = null;

  for (const part of parts) {
    const mod = MODIFIER_ALIASES[part.toLowerCase()];
    if (mod === 'Mod') hasMod = true;
    else if (mod === 'Alt') hasAlt = true;
    else if (mod === 'Shift') hasShift = true;
    else keyToken = normalizeKeyToken(part);
  }

  if (!keyToken) {
    throw new Error(`Invalid shortcut combo without a primary key: "${combo}"`);
  }

  return formatNormalizedTokens(hasMod, hasAlt, hasShift, keyToken);
}

/**
 * Normalize a DOM `KeyboardEvent` (or minimal mock) into the same canonical combo string,
 * or `null` if the event is a bare modifier key.
 */
export function formatKeyboardEventCombo(
  event: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'> & {
    code?: string;
  }
): string | null {
  const keyToken = normalizeKeyToken(event.key, event.code);
  if (!keyToken) return null;
  return formatNormalizedTokens(
    Boolean(event.ctrlKey || event.metaKey),
    Boolean(event.altKey),
    Boolean(event.shiftKey),
    keyToken
  );
}

/**
 * Convert a shortcut spec into a short human-readable keycap label (Windows/Indonesian UI).
 */
export function formatShortcutDisplay(spec: ShortcutSpec): string {
  if (spec.display) return spec.display;
  const normalized = normalizeShortcutCombo(spec.combo);
  return normalized
    .split('+')
    .map((token) => {
      if (token === 'Mod') return 'Ctrl';
      if (token === 'ArrowLeft') return '←';
      if (token === 'ArrowRight') return '→';
      if (token === 'ArrowUp') return '↑';
      if (token === 'ArrowDown') return '↓';
      return token;
    })
    .join(' ');
}

export function isEditableEventTarget(target: EventTarget | null): boolean {
  if (!target || typeof target !== 'object') return false;
  const el = target as HTMLElement;
  if (typeof el.tagName !== 'string') return false;
  return (
    el.tagName === 'INPUT' ||
    el.tagName === 'TEXTAREA' ||
    el.tagName === 'SELECT' ||
    Boolean(el.isContentEditable)
  );
}

/**
 * Detect shortcut collisions among enabled commands within the same scope.
 */
export function detectShortcutConflicts(
  commands: readonly RegisteredCommand[]
): ShortcutConflict[] {
  const seen = new Map<string, string>();
  const conflicts: ShortcutConflict[] = [];

  for (const cmd of commands) {
    if (cmd.enabled === false) continue;
    for (const spec of cmd.shortcuts ?? []) {
      const normalized = normalizeShortcutCombo(spec.combo);
      const key = `${cmd.scope}::${normalized}`;
      const existing = seen.get(key);
      if (existing && existing !== cmd.id) {
        conflicts.push({
          combo: normalized,
          scope: cmd.scope,
          commandIds: [existing, cmd.id],
        });
      } else {
        seen.set(key, cmd.id);
      }
    }
  }

  return conflicts;
}

/**
 * Score & filter commands using fuzzy subsequence + token substring matching.
 * Higher score ranks earlier; returns matching commands in relevance order.
 */
export function fuzzyFilterCommands(
  commands: readonly RegisteredCommand[],
  query: string
): RegisteredCommand[] {
  const q = query.trim().toLowerCase();
  if (!q) {
    return commands.filter((cmd) => cmd.enabled !== false && !cmd.hiddenInPalette);
  }

  const scored: Array<{ cmd: RegisteredCommand; score: number }> = [];
  for (const cmd of commands) {
    if (cmd.enabled === false || cmd.hiddenInPalette) continue;
    const haystack = [cmd.title, ...(cmd.keywords ?? [])].join(' ').toLowerCase();

    if (cmd.title.toLowerCase().startsWith(q)) {
      scored.push({ cmd, score: 100 });
      continue;
    }
    const idx = haystack.indexOf(q);
    if (idx !== -1) {
      scored.push({ cmd, score: 80 - Math.min(30, idx) });
      continue;
    }

    // Subsequence match in order across haystack
    let qi = 0;
    let gaps = 0;
    for (let hi = 0; hi < haystack.length && qi < q.length; hi += 1) {
      if (haystack[hi] === q[qi]) {
        qi += 1;
      } else if (qi > 0) {
        gaps += 1;
      }
    }
    if (qi === q.length) {
      scored.push({ cmd, score: Math.max(10, 50 - gaps) });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.map((entry) => entry.cmd);
}

/**
 * Central shortcut & command registry supporting contextual scopes (`modal` > `editor` > `global`),
 * source-keyed lifecycle registration, and conflict detection.
 */
export class CommandRegistry {
  private readonly sources = new Map<string, readonly RegisteredCommand[]>();
  private readonly listeners = new Set<() => void>();
  private activeScopes: readonly CommandScope[] = ['global'];

  setActiveScopes(scopes: readonly CommandScope[]): void {
    const next = Array.from(new Set<CommandScope>(['global', ...scopes]));
    const unchanged =
      next.length === this.activeScopes.length && next.every((s, i) => s === this.activeScopes[i]);
    if (unchanged) return;
    this.activeScopes = next;
    this.notify();
  }

  getActiveScopes(): readonly CommandScope[] {
    return this.activeScopes;
  }

  registerSource(
    sourceId: string,
    commands: readonly RegisteredCommand[],
    options?: { throwOnConflict?: boolean }
  ): () => void {
    this.sources.set(sourceId, commands);
    if (options?.throwOnConflict) {
      const conflicts = this.getConflicts();
      if (conflicts.length > 0) {
        this.sources.delete(sourceId);
        const first = conflicts[0];
        throw new Error(
          `Shortcut conflict on ${first.combo} in scope "${first.scope}": ${first.commandIds.join(' vs ')}`
        );
      }
    }
    this.notify();
    return () => {
      if (this.sources.has(sourceId)) {
        this.sources.delete(sourceId);
        this.notify();
      }
    };
  }

  getAllCommands(): RegisteredCommand[] {
    const merged: RegisteredCommand[] = [];
    for (const list of this.sources.values()) {
      merged.push(...list);
    }
    return merged;
  }

  getActiveCommands(): RegisteredCommand[] {
    const activeSet = new Set(this.activeScopes);
    return this.getAllCommands().filter((cmd) => cmd.enabled !== false && activeSet.has(cmd.scope));
  }

  getConflicts(): ShortcutConflict[] {
    return detectShortcutConflicts(this.getAllCommands());
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }

  dispatchKeyDown(
    event: Pick<
      KeyboardEvent,
      'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey' | 'target' | 'preventDefault'
    > & { code?: string }
  ): boolean {
    const combo = formatKeyboardEventCombo(event);
    if (!combo) return false;

    const inInput = isEditableEventTarget(event.target);
    const activeSet = new Set(this.activeScopes);
    const all = this.getAllCommands();

    for (const scope of SCOPE_PRIORITY) {
      if (!activeSet.has(scope)) continue;
      for (const cmd of all) {
        if (cmd.enabled === false || cmd.scope !== scope) continue;
        const specs = cmd.shortcuts ?? [];
        const matched = specs.find((spec) => normalizeShortcutCombo(spec.combo) === combo);
        if (!matched) continue;
        if (inInput && !matched.allowInInput) {
          return false;
        }
        event.preventDefault();
        void cmd.run();
        return true;
      }
    }

    return false;
  }
}

interface RegistryContextValue {
  registry: CommandRegistry;
  commands: RegisteredCommand[];
  conflicts: ShortcutConflict[];
}

const CommandRegistryContext = createContext<RegistryContextValue | null>(null);

export interface CommandRegistryProviderProps {
  activeScopes: readonly CommandScope[];
  children: ReactNode;
}

export function CommandRegistryProvider({ activeScopes, children }: CommandRegistryProviderProps) {
  const registryRef = useRef<CommandRegistry | null>(null);
  if (!registryRef.current) {
    registryRef.current = new CommandRegistry();
  }
  const registry = registryRef.current;

  const [commands, setCommands] = useState<RegisteredCommand[]>(() => registry.getActiveCommands());
  const [conflicts, setConflicts] = useState<ShortcutConflict[]>(() => registry.getConflicts());

  useEffect(() => {
    registry.setActiveScopes(activeScopes);
  }, [activeScopes, registry]);

  useEffect(() => {
    const sync = () => {
      setCommands(registry.getActiveCommands());
      setConflicts(registry.getConflicts());
    };
    sync();
    return registry.subscribe(sync);
  }, [registry]);

  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      registry.dispatchKeyDown(ev);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [registry]);

  const value = useMemo<RegistryContextValue>(
    () => ({ registry, commands, conflicts }),
    [registry, commands, conflicts]
  );

  return createElement(CommandRegistryContext.Provider, { value }, children);
}

export function useCommandRegistry(): RegistryContextValue | null {
  return useContext(CommandRegistryContext);
}

/**
 * Register a list of commands under `sourceId`.
 * When rendered inside `<CommandRegistryProvider>`, commands flow to the central registry and
 * appear in `Ctrl+K`. When rendered standalone (e.g. isolated unit tests), attaches a lightweight
 * local registry listener so keyboard shortcuts remain functional.
 */
export function useRegisterCommands(
  sourceId: string,
  commands: readonly RegisteredCommand[],
  options?: { scopeWhenStandalone?: CommandScope }
): void {
  const ctx = useCommandRegistry();
  const registry = ctx?.registry ?? null;

  useEffect(() => {
    if (registry) {
      return registry.registerSource(sourceId, commands);
    }

    const fallback = new CommandRegistry();
    const standaloneScope = options?.scopeWhenStandalone ?? commands[0]?.scope ?? 'editor';
    fallback.setActiveScopes([standaloneScope]);
    fallback.registerSource(sourceId, commands);
    const onKeyDown = (ev: KeyboardEvent) => {
      fallback.dispatchKeyDown(ev);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [registry, sourceId, commands, options?.scopeWhenStandalone]);
}
