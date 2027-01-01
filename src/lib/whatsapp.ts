/**
 * Menormalisasi nomor HP Indonesia ke format E.164 tanpa '+' (mis. 0812-3456-7890 -> 6281234567890).
 */
export function normalizeIndoPhone(raw?: string | null): string | null {
  if (!raw) return null;
  const digits = raw.replace(/\D/g, '');
  if (!digits) return null;

  let normalized = digits;
  if (normalized.startsWith('0')) {
    normalized = `62${normalized.slice(1)}`;
  } else if (normalized.startsWith('8')) {
    normalized = `62${normalized}`;
  }

  if (normalized.length < 9 || normalized.length > 15) {
    return null;
  }
  return normalized;
}

/**
 * Membangun tautan WhatsApp Direct (`wa.me`) yang aman dengan URL encoding.
 * Jika nomor HP kosong/tidak valid, tetap membuka WhatsApp agar pengguna dapat memilih kontak.
 */
export function buildWhatsAppUrl(
  phone: string | null | undefined,
  message: string,
): string {
  const normalized = normalizeIndoPhone(phone);
  const encoded = encodeURIComponent(message);
  return normalized
    ? `https://wa.me/${normalized}?text=${encoded}`
    : `https://wa.me/?text=${encoded}`;
}
