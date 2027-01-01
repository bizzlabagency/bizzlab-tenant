import { describe, expect, it } from 'vitest';

import { formatIdr, newIdempotencyKey } from '@/lib/format';
import {
  bookingStatusTone,
  paymentStatusTone,
  roomStatusTone,
} from '@/lib/semantic-badges';
import { isValidTheme, normalizeTheme } from '@/lib/theme';

describe('format & semantic utilities', () => {
  it('formats positive, zero, and negative IDR cleanly', () => {
    expect(formatIdr(1461000)).toBe('Rp 1.461.000');
    expect(formatIdr(0)).toBe('Rp 0');
    expect(formatIdr(-81000)).toBe('-Rp 81.000');
  });

  it('generates idempotency keys matching backend validation regex', () => {
    const key = newIdempotencyKey('pay');
    expect(key).toMatch(/^[A-Za-z0-9._:-]{8,128}$/);
  });

  it('validates BizzLab theme values', () => {
    expect(isValidTheme('default')).toBe(true);
    expect(isValidTheme('dark')).toBe(true);
    expect(isValidTheme('executive')).toBe(true);
    expect(isValidTheme('obsidian_gold')).toBe(true);
    expect(isValidTheme('aurora')).toBe(true);
    expect(normalizeTheme('pro')).toBe('executive');
    expect(isValidTheme('invalid')).toBe(false);
  });

  it('maps room, payment, and booking statuses to semantic tones', () => {
    expect(roomStatusTone('AVAILABLE')).toBe('success');
    expect(roomStatusTone('OCCUPIED')).toBe('primary');
    expect(roomStatusTone('CLEANING')).toBe('warning');
    expect(paymentStatusTone('OUTSTANDING')).toBe('danger');
    expect(paymentStatusTone('CREDIT_BALANCE')).toBe('teal');
    expect(paymentStatusTone('SETTLED')).toBe('success');
    expect(bookingStatusTone('CHECKED_IN')).toBe('primary');
  });
});
