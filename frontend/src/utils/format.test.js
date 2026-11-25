import { describe, expect, it } from 'vitest';
import { bytes, duration, initials, ms, percent, titleCase } from './format';

describe('format', () => {
  it('formats durations', () => {
    expect(duration(59)).toBe('59s');
    expect(duration(3720)).toBe('1h 2m');
  });
  it('formats latency and bytes', () => {
    expect(ms(842)).toBe('842 ms');
    expect(bytes(1536)).toMatch(/1\.5/);
  });
  it('handles missing values', () => {
    expect(ms(null)).toBe('–');
    expect(percent(undefined)).toBe('–');
  });
  it('builds initials and readable titles', () => {
    expect(initials('Roman Urdu')).toBe('RU');
    expect(titleCase('heapUsedMb')).toBe('Heap Used Mb');
    expect(titleCase('failure_reason')).toBe('Failure reason');
  });
});
