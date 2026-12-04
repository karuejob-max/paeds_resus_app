/** Paeds Resus support on WhatsApp: where a nurse can text to ask what a role or reminder means. */
export const SUPPORT_WHATSAPP_NUMBER = "254706781260";

export function supportWhatsAppUrl(message: string): string {
  return `https://wa.me/${SUPPORT_WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`;
}
