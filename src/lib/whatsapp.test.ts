import { describe, expect, it } from 'vitest';

import { buildWhatsAppUrl, normalizeIndoPhone } from '@/lib/whatsapp';

describe('WhatsApp Direct Helper', () => {
  it('menormalisasi berbagai format nomor Indonesia ke 62...', () => {
    expect(normalizeIndoPhone('0812-3456-7890')).toBe('6281234567890');
    expect(normalizeIndoPhone('+62 812 3456 7890')).toBe('6281234567890');
    expect(normalizeIndoPhone('81234567890')).toBe('6281234567890');
    expect(normalizeIndoPhone('6281234567890')).toBe('6281234567890');
    expect(normalizeIndoPhone('')).toBeNull();
    expect(normalizeIndoPhone('123')).toBeNull();
  });

  it('membangun tautan wa.me dengan atau tanpa nomor', () => {
    expect(buildWhatsAppUrl('081234567890', 'Halo Kak')).toBe(
      'https://wa.me/6281234567890?text=Halo%20Kak',
    );
    expect(buildWhatsAppUrl('', 'Halo Kak')).toBe(
      'https://wa.me/?text=Halo%20Kak',
    );
  });
});
