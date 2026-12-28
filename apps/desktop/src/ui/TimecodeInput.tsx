import { DEFAULT_LOCALE, SupportedLocale, t } from '@klypwise/i18n';
import { useEffect, useId, useState } from 'react';
import {
  formatTimecodeInput,
  MAX_TIMECODE_SECONDS,
  nudgeTimecode,
  validateSingleTimecode,
} from '../utils/timecode';
import { Input } from './Input';

export interface TimecodeInputProps {
  valueSeconds: number;
  onChangeSeconds: (nextSeconds: number) => void;
  minSeconds?: number;
  maxSeconds?: number;
  stepSeconds?: number;
  label?: string;
  error?: string;
  disabled?: boolean;
  size?: '28' | '32' | '38';
  locale?: SupportedLocale;
  id?: string;
  'data-testid'?: string;
  ariaLabel?: string;
}

export function TimecodeInput({
  valueSeconds,
  onChangeSeconds,
  minSeconds = 0,
  maxSeconds = MAX_TIMECODE_SECONDS,
  stepSeconds = 1,
  label,
  error: externalError,
  disabled = false,
  size = '38',
  locale = DEFAULT_LOCALE,
  id,
  'data-testid': testId,
  ariaLabel,
}: TimecodeInputProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const [draft, setDraft] = useState<string>(() => formatTimecodeInput(valueSeconds));
  const [internalError, setInternalError] = useState<string | undefined>(undefined);
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setDraft(formatTimecodeInput(valueSeconds));
      setInternalError(undefined);
    }
  }, [valueSeconds, focused]);

  const commitDraft = (raw: string) => {
    const res = validateSingleTimecode(raw, { minSeconds, maxSeconds });
    if (res.valid) {
      setInternalError(undefined);
      setDraft(res.formatted);
      onChangeSeconds(res.seconds);
    } else {
      setInternalError(
        res.reasonKey === 'range.errExceedsDuration'
          ? t('range.errExceedsDuration', { duration: formatTimecodeInput(maxSeconds) }, locale)
          : t('range.errInvalidFormat', undefined, locale)
      );
    }
  };

  const handleKeyDown = (ev: React.KeyboardEvent<HTMLInputElement>) => {
    if (disabled) return;
    if (ev.key === 'ArrowUp' || ev.key === 'ArrowDown') {
      ev.preventDefault();
      const multiplier = ev.shiftKey ? 5 : ev.altKey ? 0.1 : 1;
      const delta = (ev.key === 'ArrowUp' ? 1 : -1) * stepSeconds * multiplier;
      const currentValidation = validateSingleTimecode(draft, { minSeconds, maxSeconds });
      const base = currentValidation.valid ? currentValidation.seconds : valueSeconds;
      const next = nudgeTimecode(base, delta, minSeconds, maxSeconds);
      setInternalError(undefined);
      setDraft(formatTimecodeInput(next));
      onChangeSeconds(next);
    } else if (ev.key === 'Enter') {
      ev.preventDefault();
      commitDraft(draft);
    }
  };

  return (
    <Input
      id={inputId}
      data-testid={testId}
      aria-label={ariaLabel}
      label={label}
      size={size}
      mono
      disabled={disabled}
      value={draft}
      error={externalError ?? internalError}
      onFocus={() => setFocused(true)}
      onChange={(ev) => {
        setDraft(ev.target.value);
        if (internalError) setInternalError(undefined);
      }}
      onBlur={() => {
        setFocused(false);
        commitDraft(draft);
      }}
      onKeyDown={handleKeyDown}
    />
  );
}
