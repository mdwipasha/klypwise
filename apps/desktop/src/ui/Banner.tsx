import { DEFAULT_LOCALE, SupportedLocale, t } from '@klypwise/i18n';
import { AlertCircle, AlertTriangle, Info } from 'lucide-react';
import { useState } from 'react';
import type { AppCommandError } from '../ipc/bindings';
import { copyTextToClipboard } from '../utils/format';
import { Button } from './Button';
import { Chip } from './Chip';

export type BannerTone = 'error' | 'warning' | 'info';

export interface ErrorBannerAction {
  label: string;
  onClick: () => void;
  variant?: 'primary' | 'secondary';
}

export interface ErrorBannerModel {
  code: string;
  title?: string;
  message: string;
  redactedDetail?: string;
  actions?: ErrorBannerAction[];
}

export function resolveFriendlyErrorBody(err: AppCommandError, locale: SupportedLocale): string {
  const translated = t(err.message_key, undefined, locale);
  return translated !== err.message_key ? translated : err.message;
}

export function toErrorBannerModel(
  err: AppCommandError,
  locale: SupportedLocale,
  actions?: ErrorBannerAction[]
): ErrorBannerModel {
  return {
    code: err.code,
    message: resolveFriendlyErrorBody(err, locale),
    redactedDetail: err.detail || err.message,
    actions,
  };
}

export interface BannerProps {
  tone?: BannerTone;
  error: ErrorBannerModel;
  locale?: SupportedLocale;
  onOpenDiagnostics?: () => void;
  onCopyDetail?: (copiedText: string) => Promise<void> | void;
  testId?: string;
}

const CONTAINER_CLASSES: Record<BannerTone, string> = {
  error: 'bg-kw-danger-weak border-kw-danger/45 text-kw-text',
  warning: 'bg-kw-warning-weak border-kw-warning/45 text-kw-text',
  info: 'bg-kw-info-weak border-kw-info/45 text-kw-text',
};

const TITLE_CLASSES: Record<BannerTone, string> = {
  error: 'text-kw-danger',
  warning: 'text-kw-warning',
  info: 'text-kw-info',
};

export function Banner({
  tone = 'error',
  error,
  locale = DEFAULT_LOCALE,
  onOpenDiagnostics,
  onCopyDetail,
  testId = 'shared-error-banner',
}: BannerProps) {
  const [copied, setCopied] = useState(false);
  const [techExpanded, setTechExpanded] = useState(false);

  const resolvedTitle =
    error.title ??
    (() => {
      const key = `err.${error.code}.title`;
      const translated = t(key, undefined, locale);
      return translated === key ? t('err.E_UNKNOWN.title', undefined, locale) : translated;
    })();

  const technicalText = error.redactedDetail?.trim() ? error.redactedDetail.trim() : null;

  const singleErrorPayload = [
    `[${error.code}] ${resolvedTitle}`,
    error.message,
    technicalText && technicalText !== error.message ? technicalText : null,
  ]
    .filter(Boolean)
    .join('\n');

  const handleCopy = async () => {
    if (onCopyDetail) {
      await onCopyDetail(singleErrorPayload);
    } else {
      await copyTextToClipboard(singleErrorPayload).catch(() => undefined);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const ToneIcon = tone === 'warning' ? AlertTriangle : tone === 'info' ? Info : AlertCircle;
  const chipTone = tone === 'error' ? 'danger' : tone === 'warning' ? 'warning' : 'info';

  return (
    <div
      data-testid={testId}
      data-tone={tone}
      role={tone === 'info' ? 'status' : 'alert'}
      className={`border rounded-kw-lg p-4 text-[13px] leading-5 space-y-2.5 ${CONTAINER_CLASSES[tone]}`}
    >
      <div className="flex items-center justify-between gap-2">
        <span
          className={`inline-flex items-center gap-2 font-semibold text-[14px] ${TITLE_CLASSES[tone]}`}
        >
          <ToneIcon size={16} strokeWidth={1.5} aria-hidden="true" />
          <span>{resolvedTitle}</span>
        </span>
        {error.code && (
          <Chip tone={chipTone} mono>
            {error.code}
          </Chip>
        )}
      </div>

      <p className="text-kw-text leading-5">{error.message}</p>

      <div className="flex flex-wrap items-center gap-2 pt-0.5">
        {error.actions?.map((act) => (
          <Button
            key={act.label}
            variant={
              act.variant === 'primary' ? (tone === 'error' ? 'danger' : 'primary') : 'secondary'
            }
            size="28"
            onClick={act.onClick}
          >
            {act.label}
          </Button>
        ))}

        <Button variant="secondary" size="28" onClick={() => void handleCopy()}>
          {copied
            ? t('errorBanner.copiedDetail', undefined, locale)
            : t('errorBanner.copyDetail', undefined, locale)}
        </Button>

        {technicalText && (
          <Button
            variant="ghost"
            size="28"
            aria-expanded={techExpanded}
            onClick={() => setTechExpanded((prev) => !prev)}
          >
            {techExpanded
              ? t('errorBanner.hideTechnicalDetail', undefined, locale)
              : t('errorBanner.technicalDetail', undefined, locale)}
          </Button>
        )}

        {onOpenDiagnostics && (
          <Button variant="ghost" size="28" onClick={onOpenDiagnostics}>
            {t('errorBanner.openDiagnostics', undefined, locale)}
          </Button>
        )}
      </div>

      {techExpanded && technicalText && (
        <pre
          data-testid={`${testId}-technical-detail`}
          className="bg-kw-bg border border-kw-border rounded-kw-md p-2.5 text-[11px] leading-4 font-mono kw-tnum text-kw-text-muted whitespace-pre-wrap break-words max-h-40 overflow-auto"
        >
          {technicalText}
        </pre>
      )}
    </div>
  );
}
