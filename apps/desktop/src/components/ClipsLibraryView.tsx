import { SupportedLocale, t } from '@klypwise/i18n';
import { convertFileSrc } from '@tauri-apps/api/core';
import { Film, FolderOpen, MoreVertical, Play, Search, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { commands, ExportLibraryRecord } from '../ipc/bindings';
import { Button, Chip, Dialog, EmptyState, IconButton, Input, Menu, Skeleton } from '../ui';
import { formatBytesHuman, formatDurationHms } from '../utils/format';

export type ClipsFilter = 'all' | 'this_week' | 'portrait';

export interface ClipsLibraryViewProps {
  locale: SupportedLocale;
  workspaceRoot?: string | null;
  onGoProjects: () => void;
  onSeenUpdated?: (unseenCount: number) => void;
}

const PAGE_LIMIT = 40;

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

function formatExportDate(unixSecs: number, locale: SupportedLocale): string {
  if (!Number.isFinite(unixSecs) || unixSecs <= 0) return '-';
  try {
    const dt = new Date(unixSecs * 1000);
    const intlLocale = locale === 'en' ? 'en-US' : 'id-ID';
    return (
      dt.toLocaleDateString(intlLocale, {
        day: 'numeric',
        month: 'short',
      }) +
      ' ' +
      dt.toLocaleTimeString(intlLocale, {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      })
    );
  } catch {
    return '-';
  }
}

function dirnameFromPath(filePath: string): string {
  const idx = Math.max(filePath.lastIndexOf('\\'), filePath.lastIndexOf('/'));
  return idx > 0 ? filePath.slice(0, idx) : filePath;
}

function ClipCardThumb({
  src,
  durationMs,
  fileExists,
  missingLabel,
}: {
  src: string | null;
  durationMs: number;
  fileExists: boolean;
  missingLabel: string;
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  return (
    <div className="relative aspect-[9/16] w-full rounded-kw-lg overflow-hidden bg-kw-surface border border-kw-border-subtle flex items-center justify-center">
      {!fileExists ? (
        <div className="absolute inset-0 bg-kw-bg/75 flex items-center justify-center p-3 text-center">
          <Chip tone="warning" dot>
            {missingLabel}
          </Chip>
        </div>
      ) : src && !failed ? (
        <img
          src={src}
          alt=""
          className="w-full h-full object-cover"
          loading="lazy"
          onError={() => setFailed(true)}
        />
      ) : (
        <Film size={24} strokeWidth={1.5} className="text-kw-text-muted" aria-hidden="true" />
      )}
      {durationMs > 0 && (
        <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded-[4px] bg-kw-bg/90 text-kw-text font-mono kw-tnum text-[11px] leading-none">
          {formatDurationHms(Math.round(durationMs / 1000))}
        </span>
      )}
    </div>
  );
}

export function ClipsLibraryView({
  locale,
  workspaceRoot,
  onGoProjects,
  onSeenUpdated,
}: ClipsLibraryViewProps) {
  const [filter, setFilter] = useState<ClipsFilter>('all');
  const [searchDraft, setSearchDraft] = useState('');
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<ExportLibraryRecord[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  const [confirmRemove, setConfirmRemove] = useState<ExportLibraryRecord | null>(null);
  const [confirmTrash, setConfirmTrash] = useState<ExportLibraryRecord | null>(null);
  const [busyAction, setBusyAction] = useState(false);

  // Debounce search input cleanly (200 ms)
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setQuery(searchDraft.trim());
    }, 200);
    return () => window.clearTimeout(timer);
  }, [searchDraft]);

  const fetchPage = useCallback(
    async (cursor: string | null, append: boolean) => {
      if (append) setLoadingMore(true);
      else setLoading(true);
      try {
        const res = await commands.listExports(filter, query, cursor, PAGE_LIMIT);
        if (res.status === 'ok') {
          setItems((prev) => (append ? [...prev, ...res.data.items] : res.data.items));
          setTotalCount(res.data.total_count);
          setNextCursor(res.data.next_cursor);
          // Trigger lazy non-blocking backfill if any visible existing clip lacks a thumbnail
          if (
            res.data.items.some((it) => it.file_exists && !it.thumbnail_rel_path) &&
            typeof commands.backfillExportThumbnails === 'function'
          ) {
            void commands
              .backfillExportThumbnails(8)
              .then((bf) => {
                if (bf.status === 'ok' && bf.data > 0) {
                  void commands.listExports(filter, query, null, PAGE_LIMIT).then((ref) => {
                    if (ref.status === 'ok') {
                      setItems(ref.data.items);
                      setTotalCount(ref.data.total_count);
                      setNextCursor(ref.data.next_cursor);
                    }
                  });
                }
              })
              .catch(() => undefined);
          }
        }
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [filter, query]
  );

  useEffect(() => {
    void fetchPage(null, false);
  }, [fetchPage]);

  useEffect(() => {
    if (typeof commands.markExportsSeen === 'function') {
      void commands
        .markExportsSeen()
        .then(() => {
          onSeenUpdated?.(0);
        })
        .catch(() => undefined);
    }
  }, [onSeenUpdated]);

  const handleConfirmRemove = async () => {
    if (!confirmRemove) return;
    setBusyAction(true);
    try {
      const res = await commands.deleteExportEntry(confirmRemove.id);
      if (res.status === 'ok' && res.data) {
        setItems((prev) => prev.filter((it) => it.id !== confirmRemove.id));
        setTotalCount((prev) => Math.max(0, prev - 1));
        setConfirmRemove(null);
      }
    } finally {
      setBusyAction(false);
    }
  };

  const handleConfirmTrash = async () => {
    if (!confirmTrash) return;
    setBusyAction(true);
    try {
      const res = await commands.trashExportFile(confirmTrash.id);
      if (res.status === 'ok' && res.data) {
        setItems((prev) => prev.filter((it) => it.id !== confirmTrash.id));
        setTotalCount((prev) => Math.max(0, prev - 1));
        setConfirmTrash(null);
      }
    } finally {
      setBusyAction(false);
    }
  };

  const filters: Array<{ id: ClipsFilter; label: string }> = [
    { id: 'all', label: t('clips.filterAll', undefined, locale) },
    { id: 'this_week', label: t('clips.filterWeek', undefined, locale) },
    { id: 'portrait', label: t('clips.filterPortrait', undefined, locale) },
  ];

  const hasActiveFilterOrQuery = filter !== 'all' || query.length > 0;

  return (
    <div data-testid="clips-library-view" className="max-w-[1040px] mx-auto py-8 px-2 space-y-5">
      {/* Header matching Hasil klip.png */}
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <h1 className="text-[24px] leading-8 font-semibold tracking-[-0.02em] text-kw-text">
            {t('clips.title', undefined, locale)}
          </h1>
          <Chip tone="neutral" mono data-testid="clips-count-badge">
            {t('clips.countBadge', { count: totalCount }, locale)}
          </Chip>
        </div>

        <div className="w-full sm:w-[240px]">
          <Input
            data-testid="clips-search-input"
            size="32"
            value={searchDraft}
            onChange={(ev) => setSearchDraft(ev.target.value)}
            placeholder={t('clips.searchPlaceholder', undefined, locale)}
            aria-label={t('clips.searchAria', undefined, locale)}
            leftAddon={<Search size={14} strokeWidth={1.5} aria-hidden="true" />}
          />
        </div>
      </header>

      {/* Filter chips */}
      <div
        role="group"
        aria-label={t('clips.filterGroupAria', undefined, locale)}
        className="flex flex-wrap items-center gap-2"
      >
        {filters.map((f) => {
          const active = filter === f.id;
          return (
            <button
              key={f.id}
              type="button"
              data-testid={`clips-filter-${f.id}`}
              aria-pressed={active}
              onClick={() => setFilter(f.id)}
              className={[
                'h-7 min-h-[28px] px-3 rounded-kw-sm border text-[12px] leading-4 font-medium transition-colors duration-kw-fast ease-kw',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-kw-accent',
                active
                  ? 'bg-kw-raised border-kw-border text-kw-text'
                  : 'bg-transparent border-kw-border-subtle text-kw-text-muted hover:text-kw-text hover:border-kw-border',
              ].join(' ')}
            >
              {f.label}
            </button>
          );
        })}
      </div>

      {/* Content */}
      {loading ? (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(190px,1fr))] gap-4">
          {[0, 1, 2, 3].map((idx) => (
            <div key={idx} className="space-y-2.5">
              <Skeleton className="aspect-[9/16] w-full" rounded="lg" />
              <Skeleton className="h-4 w-3/4" rounded="sm" />
              <Skeleton className="h-3 w-1/2" rounded="sm" />
              <div className="flex gap-2">
                <Skeleton className="h-7 w-14" rounded="sm" />
                <Skeleton className="h-7 w-24" rounded="sm" />
              </div>
            </div>
          ))}
        </div>
      ) : items.length === 0 ? (
        hasActiveFilterOrQuery ? (
          <EmptyState
            data-testid="clips-no-match-state"
            icon={<Search size={22} strokeWidth={1.5} />}
            title={t('clips.noMatchTitle', undefined, locale)}
            description={t('clips.noMatchBody', undefined, locale)}
            actionLabel={t('clips.resetFilters', undefined, locale)}
            onAction={() => {
              setFilter('all');
              setSearchDraft('');
              setQuery('');
            }}
          />
        ) : (
          <EmptyState
            data-testid="clips-empty-state"
            icon={<Film size={22} strokeWidth={1.5} />}
            title={t('clips.emptyTitle', undefined, locale)}
            description={t('clips.emptyBody', undefined, locale)}
            actionLabel={t('clips.emptyCta', undefined, locale)}
            onAction={onGoProjects}
          />
        )
      ) : (
        <>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(204px,1fr))] gap-4">
            {items.map((item) => {
              const title = t(
                'clips.clipLabel',
                { title: item.project_title, index: item.clip_index },
                locale
              );
              const thumbSrc = toLocalAssetUrl(workspaceRoot, item.thumbnail_rel_path);
              return (
                <article
                  key={item.id}
                  data-testid={`clip-card-${item.id}`}
                  className="flex flex-col h-full gap-2 min-w-0"
                >
                  <ClipCardThumb
                    src={thumbSrc}
                    durationMs={item.duration_ms}
                    fileExists={item.file_exists}
                    missingLabel={t('clips.missingBadge', undefined, locale)}
                  />

                  <div className="space-y-0.5 min-w-0">
                    <h2 className="text-[13px] leading-4 font-semibold text-kw-text line-clamp-2">
                      {title}
                    </h2>
                    <p className="text-[11px] leading-4 text-kw-text-muted font-mono kw-tnum truncate">
                      {formatBytesHuman(item.file_size_bytes)} ·{' '}
                      {formatExportDate(item.created_at, locale)}
                    </p>
                    <p className="text-[10px] leading-3 text-kw-text-muted font-mono kw-tnum truncate">
                      {`${item.width}×${item.height} · ${item.fps} fps · ${item.encoder}`}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 pt-0.5 mt-auto">
                    {item.file_exists ? (
                      <>
                        <Button
                          size="28"
                          variant="secondary"
                          leftIcon={<Play size={12} strokeWidth={1.5} />}
                          data-testid={`clip-play-${item.id}`}
                          onClick={() => void commands.playExportedFile(item.output_path)}
                        >
                          {t('clips.play', undefined, locale)}
                        </Button>
                        <Button
                          size="28"
                          variant="secondary"
                          leftIcon={<FolderOpen size={12} strokeWidth={1.5} />}
                          data-testid={`clip-folder-${item.id}`}
                          onClick={() =>
                            void commands.openExportFolder(dirnameFromPath(item.output_path))
                          }
                        >
                          {t('clips.openFolder', undefined, locale)}
                        </Button>
                      </>
                    ) : (
                      <Button
                        size="28"
                        variant="secondary"
                        data-testid={`clip-remove-missing-${item.id}`}
                        onClick={() => setConfirmRemove(item)}
                      >
                        {t('clips.removeFromList', undefined, locale)}
                      </Button>
                    )}

                    <div className="ml-auto">
                      <Menu
                        align="right"
                        ariaLabel={t('clips.cardMenuAria', { title }, locale)}
                        trigger={({ toggle, ...aria }) => (
                          <IconButton
                            size="28"
                            variant="ghost"
                            data-testid={`clip-menu-btn-${item.id}`}
                            label={t('clips.cardMenuAria', { title }, locale)}
                            icon={<MoreVertical size={14} strokeWidth={1.5} />}
                            onClick={toggle}
                            {...aria}
                          />
                        )}
                        items={[
                          {
                            id: 'remove',
                            label: t('clips.removeFromList', undefined, locale),
                            onSelect: () => setConfirmRemove(item),
                          },
                          ...(item.file_exists
                            ? [
                                {
                                  id: 'trash',
                                  label: t('clips.trashFile', undefined, locale),
                                  icon: <Trash2 size={14} strokeWidth={1.5} />,
                                  danger: true,
                                  onSelect: () => setConfirmTrash(item),
                                },
                              ]
                            : []),
                        ]}
                      />
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          {nextCursor && (
            <div className="flex justify-center pt-2">
              <Button
                variant="secondary"
                size="32"
                loading={loadingMore}
                data-testid="clips-load-more"
                onClick={() => void fetchPage(nextCursor, true)}
              >
                {loadingMore
                  ? t('clips.loadingMore', undefined, locale)
                  : t('clips.loadMore', undefined, locale)}
              </Button>
            </div>
          )}
        </>
      )}

      {/* Confirm remove from list dialog */}
      <Dialog
        open={Boolean(confirmRemove)}
        onClose={() => setConfirmRemove(null)}
        locale={locale}
        data-testid="confirm-remove-clip-dialog"
        title={t('clips.removeDialogTitle', undefined, locale)}
        description={
          confirmRemove
            ? t(
                'clips.removeDialogBody',
                {
                  title: t(
                    'clips.clipLabel',
                    { title: confirmRemove.project_title, index: confirmRemove.clip_index },
                    locale
                  ),
                },
                locale
              )
            : undefined
        }
        footer={
          <>
            <Button variant="secondary" size="32" onClick={() => setConfirmRemove(null)}>
              {t('home.cancelAction', undefined, locale)}
            </Button>
            <Button
              variant="danger"
              size="32"
              loading={busyAction}
              data-testid="confirm-remove-clip-btn"
              onClick={() => void handleConfirmRemove()}
            >
              {t('clips.removeConfirm', undefined, locale)}
            </Button>
          </>
        }
      >
        <div className="text-[12px] text-kw-text-muted font-mono kw-tnum">
          {confirmRemove ? formatBytesHuman(confirmRemove.file_size_bytes) : ''}
        </div>
      </Dialog>

      {/* Confirm move file to Recycle Bin dialog */}
      <Dialog
        open={Boolean(confirmTrash)}
        onClose={() => setConfirmTrash(null)}
        locale={locale}
        data-testid="confirm-trash-clip-dialog"
        title={t('clips.trashDialogTitle', undefined, locale)}
        description={
          confirmTrash
            ? t(
                'clips.trashDialogBody',
                {
                  title: t(
                    'clips.clipLabel',
                    { title: confirmTrash.project_title, index: confirmTrash.clip_index },
                    locale
                  ),
                },
                locale
              )
            : undefined
        }
        footer={
          <>
            <Button variant="secondary" size="32" onClick={() => setConfirmTrash(null)}>
              {t('home.cancelAction', undefined, locale)}
            </Button>
            <Button
              variant="danger"
              size="32"
              loading={busyAction}
              data-testid="confirm-trash-clip-btn"
              onClick={() => void handleConfirmTrash()}
            >
              {t('clips.trashConfirm', undefined, locale)}
            </Button>
          </>
        }
      >
        <div className="text-[12px] text-kw-text-muted font-mono kw-tnum">
          {confirmTrash ? formatBytesHuman(confirmTrash.file_size_bytes) : ''}
        </div>
      </Dialog>
    </div>
  );
}
