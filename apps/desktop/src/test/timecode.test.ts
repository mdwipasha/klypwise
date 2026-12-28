import { describe, expect, it } from 'vitest';
import {
  formatTimecodeInput,
  MAX_TIMECODE_SECONDS,
  nudgeTimecode,
  parseTimecode,
  validateClipRange,
  validateSingleTimecode,
} from '../utils/timecode';

describe('timecode pure functions', () => {
  it('parses HH:MM:SS, MM:SS, seconds, and optional fractional tenths', () => {
    expect(parseTimecode('1:02:03')).toBe(3723);
    expect(parseTimecode('62:03')).toBe(3723);
    expect(parseTimecode('3723')).toBe(3723);
    expect(parseTimecode('00:05:39.6')).toBe(339.6);
    expect(parseTimecode('90.5')).toBe(90.5);
    expect(parseTimecode('0')).toBe(0);
    expect(parseTimecode('24:00:00')).toBe(MAX_TIMECODE_SECONDS);
  });

  it('rejects malformed, negative, or out-of-range timecode strings', () => {
    expect(parseTimecode('')).toBeNull();
    expect(parseTimecode('-5')).toBeNull();
    expect(parseTimecode('01:60')).toBeNull();
    expect(parseTimecode('01:02:60')).toBeNull();
    expect(parseTimecode('1:2:3:4')).toBeNull();
    expect(parseTimecode('abc')).toBeNull();
    expect(parseTimecode('24:00:01')).toBeNull();
  });

  it('formats seconds canonically into HH:MM:SS or HH:MM:SS.s', () => {
    expect(formatTimecodeInput(0)).toBe('00:00:00');
    expect(formatTimecodeInput(339.6)).toBe('00:05:39.6');
    expect(formatTimecodeInput(3723)).toBe('01:02:03');
    expect(formatTimecodeInput(-10)).toBe('00:00:00');
  });

  it('nudges seconds and clamps cleanly within bounds', () => {
    expect(nudgeTimecode(10, 1, 0, 120)).toBe(11);
    expect(nudgeTimecode(10, -15, 0, 120)).toBe(0);
    expect(nudgeTimecode(118, 5, 0, 120)).toBe(120);
    expect(nudgeTimecode(5.2, 0.3, 2, 10)).toBe(5.5);
  });

  it('validates single timecode strings against bounds', () => {
    expect(validateSingleTimecode('00:05:39.6', { minSeconds: 0, maxSeconds: 600 })).toEqual({
      valid: true,
      seconds: 339.6,
      formatted: '00:05:39.6',
    });
    expect(validateSingleTimecode('12:99')).toEqual({
      valid: false,
      reasonKey: 'range.errInvalidFormat',
    });
    expect(validateSingleTimecode('00:12:00', { minSeconds: 0, maxSeconds: 600 })).toEqual({
      valid: false,
      reasonKey: 'range.errExceedsDuration',
    });
  });

  it('validates full clip range constraints', () => {
    expect(
      validateClipRange({
        startSeconds: 339.6,
        endSeconds: 390,
        videoDurationSeconds: 602,
        maxRangeSeconds: 300,
      })
    ).toEqual({
      valid: true,
      startSeconds: 339.6,
      endSeconds: 390,
      durationSeconds: 50.4,
    });
    expect(
      validateClipRange({
        startSeconds: 10,
        endSeconds: 320,
        videoDurationSeconds: 600,
        maxRangeSeconds: 300,
      })
    ).toEqual({
      valid: false,
      code: 'E_RANGE_TOO_LONG',
      reasonKey: 'range.errMaxDuration',
    });
  });
});
