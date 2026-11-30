/**
 * Full-name rules. Certificates, rotas and licence checks all depend on a person's name being spelled the same way
 * everywhere, so we ask for all three names (first, middle, surname). Someone who truly has two can say so.
 */
export type NameCheck = { ok: true; name: string } | { ok: false; message: string };

const TOKEN = /^\p{L}[\p{L}'’.\-]*$/u;

export function checkFullName(raw: unknown, opts: { onlyTwoNames?: boolean } = {}): NameCheck {
  const name = typeof raw === "string" ? raw.replace(/\s+/g, " ").trim() : "";
  if (!name) return { ok: false, message: "Enter your full name." };
  if (name.length > 200) return { ok: false, message: "That name is too long." };
  const parts = name.split(" ");
  if (parts.some(p => !TOKEN.test(p) || p.replace(/[^\p{L}]/gu, "").length < 2)) {
    return { ok: false, message: "Use your names in full, with letters only (no initials, numbers or symbols)." };
  }
  const needed = opts.onlyTwoNames ? 2 : 3;
  if (parts.length < needed) {
    return { ok: false, message: opts.onlyTwoNames ? "Enter both of your names." : "Enter all three of your names (first, middle and surname), as on your ID and certificates. If you only have two, tick the box below." };
  }
  return { ok: true, name };
}
