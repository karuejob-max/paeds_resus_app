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

export interface NameParts { first: string; second: string; surname: string }

/** Prefill the three boxes from one stored name: first word, last word, anything between goes in "second". */
export function splitFullName(raw: string | null | undefined): NameParts {
  const parts = (raw ?? "").replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  if (parts.length === 0) return { first: "", second: "", surname: "" };
  if (parts.length === 1) return { first: parts[0], second: "", surname: "" };
  if (parts.length === 2) return { first: parts[0], second: "", surname: parts[1] };
  return { first: parts[0], second: parts.slice(1, -1).join(" "), surname: parts[parts.length - 1] };
}

export function composeFullName(p: NameParts): string {
  return [p.first, p.second, p.surname].map(x => x.trim()).filter(Boolean).join(" ");
}

/** Checks the three boxes. Without a second name the person must say they only have two. */
export function checkNameParts(p: NameParts, opts: { onlyTwoNames?: boolean } = {}): NameCheck {
  if (!p.first.trim()) return { ok: false, message: "Enter your first name." };
  if (!p.surname.trim()) return { ok: false, message: "Enter your surname." };
  if (!opts.onlyTwoNames && !p.second.trim()) return { ok: false, message: "Enter your second name. If you only have two names, tick the box below." };
  return checkFullName(composeFullName(p), opts);
}

/** Capitalise the first letter of every part of a name ("jane wanjiru-muthoni" -> "Jane Wanjiru-Muthoni"). Later letters are left as typed, so "McDonald" survives. */
export function capitalizeNameWords(value: string): string {
  return value.replace(/(^|[\s\-'’])(\p{Ll})/gu, (_m, sep: string, ch: string) => sep + ch.toLocaleUpperCase());
}
