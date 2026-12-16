import { eq } from "drizzle-orm";
import { platformSettings } from "../../drizzle/schema";
import { CODE_READY_CARD_LABEL, CODE_READY_CARD_USD, CODE_READY_REFERENCE_KES_PER_USD, cardAddOnKes, type CodeReadyCard } from "@shared/code-ready-pricing";

/**
 * Today's shilling-to-dollar rate for the AHA card add-ons, set by an admin. The add-ons are priced in dollars;
 * this only says what that is in shillings. Also holds whether the AHA PALS card can currently be issued.
 */
type Db = any;
const KEY = "code_ready_card_rate";

export type CardRate = { kesPerUsd: number; setAt: string | null; palsAvailable: boolean };
const DEFAULT_RATE: CardRate = { kesPerUsd: CODE_READY_REFERENCE_KES_PER_USD, setAt: null, palsAvailable: false };

export async function getCardRate(db: Db): Promise<CardRate> {
  try {
    const [row] = await db.select({ v: platformSettings.settingValue }).from(platformSettings).where(eq(platformSettings.settingKey, KEY)).limit(1);
    const saved = row?.v ? JSON.parse(row.v) : null;
    return saved && Number(saved.kesPerUsd) > 0 ? { ...DEFAULT_RATE, ...saved } : DEFAULT_RATE;
  } catch {
    return DEFAULT_RATE;
  }
}

export async function setCardRate(db: Db, input: { kesPerUsd: number; palsAvailable: boolean }): Promise<CardRate> {
  const rate: CardRate = { kesPerUsd: input.kesPerUsd, palsAvailable: input.palsAvailable, setAt: new Date().toISOString() };
  const settingValue = JSON.stringify(rate);
  await db.insert(platformSettings).values({ settingKey: KEY, settingValue }).onDuplicateKeyUpdate({ set: { settingValue } });
  return rate;
}

/** What anyone may see: each card add-on in dollars, with today's shillings. */
export async function cardPrices(db: Db) {
  const rate = db ? await getCardRate(db) : DEFAULT_RATE;
  const cards: CodeReadyCard[] = rate.palsAvailable ? ["bls", "acls", "pals"] : ["bls", "acls"];
  return {
    kesPerUsd: rate.kesPerUsd,
    setAt: rate.setAt,
    cards: cards.map((card) => ({ card, label: CODE_READY_CARD_LABEL[card], usd: CODE_READY_CARD_USD[card], kes: cardAddOnKes(card, rate.kesPerUsd) })),
  };
}
