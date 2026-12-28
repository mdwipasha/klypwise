import { SupportedLocale, t } from '@klypwise/i18n';
import { Button, Dialog } from '../ui';

export interface FirstRunNoticeModalProps {
  locale: SupportedLocale;
  isFirstRunBlocking: boolean;
  isSaving: boolean;
  onAcknowledge: () => void | Promise<void>;
  onClose?: () => void;
}

export function FirstRunNoticeModal({
  locale,
  isFirstRunBlocking,
  isSaving,
  onAcknowledge,
  onClose,
}: FirstRunNoticeModalProps) {
  return (
    <Dialog
      open={true}
      onClose={isFirstRunBlocking ? undefined : onClose}
      closeOnEsc={!isFirstRunBlocking}
      closeOnBackdrop={!isFirstRunBlocking}
      showCloseButton={!isFirstRunBlocking && Boolean(onClose)}
      locale={locale}
      maxWidthClass="max-w-lg"
      data-testid="first-run-notice-modal"
      title={t('firstRun.title', undefined, locale)}
      description={t('firstRun.intro', undefined, locale)}
      footer={
        <>
          {!isFirstRunBlocking && onClose && (
            <Button variant="secondary" size="32" onClick={onClose}>
              {t('firstRun.closeButton', undefined, locale)}
            </Button>
          )}
          <Button
            variant="primary"
            size="32"
            loading={isSaving}
            onClick={() => void onAcknowledge()}
            data-testid="first-run-accept-btn"
          >
            {isSaving
              ? t('firstRun.savingButton', undefined, locale)
              : t('firstRun.acceptButton', undefined, locale)}
          </Button>
        </>
      }
    >
      <div className="space-y-2.5 text-[13px] leading-5">
        <div className="rounded-kw-md bg-kw-bg border border-kw-border-subtle p-3.5 space-y-1">
          <h3 className="font-medium text-kw-text">
            {t('firstRun.rightsTitle', undefined, locale)}
          </h3>
          <p className="text-[12px] leading-4 text-kw-text-muted">
            {t('firstRun.rightsBody', undefined, locale)}
          </p>
        </div>

        <div className="rounded-kw-md bg-kw-bg border border-kw-border-subtle p-3.5 space-y-1">
          <h3 className="font-medium text-kw-text">
            {t('firstRun.localDownloadTitle', undefined, locale)}
          </h3>
          <p className="text-[12px] leading-4 text-kw-text-muted">
            {t('firstRun.localDownloadBody', undefined, locale)}
          </p>
        </div>

        <div className="rounded-kw-md bg-kw-bg border border-kw-border-subtle p-3.5 space-y-1">
          <h3 className="font-medium text-kw-text">
            {t('firstRun.diagnosticsTitle', undefined, locale)}
          </h3>
          <p className="text-[12px] leading-4 text-kw-text-muted">
            {t('firstRun.diagnosticsBody', undefined, locale)}
          </p>
        </div>

        <p className="text-[11px] leading-4 text-kw-text-muted pt-1">
          {t('firstRun.rereadHint', undefined, locale)}
        </p>
      </div>
    </Dialog>
  );
}
