import { SupportedLocale, t } from '@klypwise/i18n';
import { Film, LayoutTemplate } from 'lucide-react';
import { EmptyState } from '../ui';

export interface PlaceholderEmptyViewProps {
  kind: 'clips' | 'templates';
  locale: SupportedLocale;
  onGoProjects: () => void;
}

export function PlaceholderEmptyView({ kind, locale, onGoProjects }: PlaceholderEmptyViewProps) {
  const isClips = kind === 'clips';
  return (
    <div data-testid={`placeholder-${kind}-view`} className="max-w-3xl mx-auto py-8">
      <EmptyState
        title={t(
          isClips ? 'shell.clipsEmptyTitle' : 'shell.templatesEmptyTitle',
          undefined,
          locale
        )}
        description={t(
          isClips ? 'shell.clipsEmptyBody' : 'shell.templatesEmptyBody',
          undefined,
          locale
        )}
        icon={
          isClips ? (
            <Film size={24} strokeWidth={1.5} />
          ) : (
            <LayoutTemplate size={24} strokeWidth={1.5} />
          )
        }
        actionLabel={t(
          isClips ? 'shell.clipsEmptyCta' : 'shell.templatesEmptyCta',
          undefined,
          locale
        )}
        onAction={onGoProjects}
      />
    </div>
  );
}
