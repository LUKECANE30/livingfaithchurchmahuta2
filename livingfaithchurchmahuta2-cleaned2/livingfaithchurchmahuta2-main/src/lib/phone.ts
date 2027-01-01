/** Converts a locally written Nigerian number (080...) to the international form wa.me requires. */
export const toWhatsAppNumber = (phone?: string): string => {
  const digits = (phone || '').replace(/\D/g, '');
  return digits.startsWith('0') ? `234${digits.slice(1)}` : digits;
};
