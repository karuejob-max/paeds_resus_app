import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { trpc } from "@/lib/trpc";

const kes = (n: number) => `KES ${n.toLocaleString("en-KE")}`;
const dateText = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Nairobi" });

/**
 * The Code Ready bundles: BLS only, Code Ready, and either with AHA cards. Shown to visitors with today's prices and to
 * signed-in learners, who can pick or change their bundle. What they have paid always counts; they pay the difference.
 * (The file keeps its old name so every page that shows it keeps working.)
 */
export function CodeReadyAddOns({ canBuy = false }: { canBuy?: boolean } = {}) {
  const utils = trpc.useUtils();
  const list = trpc.codeReady.bundles.useQuery(undefined, { retry: false });
  const me = trpc.codeReady.me.useQuery(undefined, { retry: false, enabled: canBuy });
  const choose = trpc.codeReady.chooseBundle.useMutation({ onSuccess: () => utils.codeReady.me.invalidate() });
  const [picked, setPicked] = useState<string | null>(null);
  if (!list.data) return null;
  const { bundles, offerOpen, offerLastDay, cards, kesPerUsd, setAt } = list.data;
  const mine = canBuy ? me.data?.bundle ?? null : null;
  const legacy = !!me.data?.legacy;
  const rows = legacy ? bundles.filter((b) => b.track === "code_ready") : bundles;
  const current = picked ?? mine?.key ?? "code_ready";
  const own = (b: (typeof bundles)[number]) => (mine && mine.key === b.key ? mine : null);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{canBuy ? "Your bundle" : "Code Ready bundles"}</CardTitle>
        <CardDescription>
          Every bundle gives you Paeds Resus certificates on your ResusPass. Add an AHA card to the bundle if you want one. If you change your bundle, what you have paid already counts and you pay only the difference.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-2 text-sm">
        {offerOpen ? (
          <p className="rounded border border-primary p-2" data-testid="offer-banner">
            December offer for the bundles marked below: only if you pay in full by {offerLastDay}.
          </p>
        ) : mine?.basis === "december_offer" ? null : (
          <p className="text-muted-foreground" data-testid="offer-ended">The year-end offer has ended.</p>
        )}
        {rows.map((b) => {
          const mineRow = own(b);
          // A learner who has earned an offer keeps that price; everyone else sees today's.
          const price = mineRow ? mineRow.owedKes : b.priceKes;
          const showStrike = b.offer && (mineRow ? mineRow.basis === "december_offer" || mineRow.openOffer : true) && b.standardKes !== price;
          return (
            <label key={b.key} className={`flex items-start gap-2 rounded border p-2 ${canBuy ? "cursor-pointer" : ""} ${current === b.key && canBuy ? "border-primary" : ""}`}>
              {canBuy ? <input type="radio" name="code-ready-bundle" className="mt-1" checked={current === b.key} onChange={() => setPicked(b.key)} /> : null}
              <span className="flex-1">
                <span className="font-medium">{b.label}</span>
                {b.offer ? <span className="ml-2 rounded bg-primary/10 px-1 text-xs">December offer</span> : null}
              </span>
              <span className="whitespace-nowrap font-semibold tabular-nums">
                {showStrike ? <span className="mr-1 font-normal text-muted-foreground line-through">{kes(b.standardKes)}</span> : null}
                {kes(price)}
              </span>
            </label>
          );
        })}
        <p className="text-xs text-muted-foreground">
          The AHA card part is priced in US dollars and paid in shillings: the BLS card is about {kes(cards.bls.kes)} and the ACLS card about {kes(cards.acls.kes)} today, at KES {kesPerUsd} to the dollar
          {setAt ? ` (set ${dateText(setAt)})` : ""}. Training prices do not change with the rate.
        </p>
        <p className="text-xs text-muted-foreground">
          An AHA card needs the full fee for your bundle, paid at least 3 weeks before your hands-on day. The card is issued only after you pass the AHA skills test. Fees are not refunded once your card has been ordered.
        </p>

        {canBuy && mine ? (
          <div className="space-y-1 rounded border p-2" data-testid="my-bundle">
            <p>
              Your bundle: <span className="font-medium">{rows.find((b) => b.key === mine.key)?.label ?? mine.key}</span>. Total {kes(mine.owedKes)}
              {mine.balanceKes > 0 ? `, ${kes(mine.balanceKes)} left to pay.` : ", all paid."}
            </p>
            {mine.openOffer ? <p>Pay {kes(mine.openOffer.priceKes)} in full by {dateText(mine.openOffer.endsAt)} to keep this price. After that it is {kes(mine.standardKes)}.</p> : null}
            {mine.legacyDeadline && mine.choice.aclsCard ? <p data-testid="legacy-deadline">Your deadline for the KES 15,000 price with the AHA ACLS card is {dateText(mine.legacyDeadline)}. After that it moves to the standard price.</p> : null}
            {mine.cardPaidBy ? <p>For your AHA card, the full fee must be in by {dateText(mine.cardPaidBy)}.</p> : null}
          </div>
        ) : null}
        {canBuy ? (
          <Button
            variant="outline"
            disabled={choose.isPending || current === mine?.key}
            onClick={() => {
              const b = bundles.find((x) => x.key === current);
              if (!b) return;
              choose.mutate({ track: b.track as "code_ready" | "bls_only", blsCard: b.key === "bls_card" || b.key === "cr_bls_card" || b.key === "cr_both_cards", aclsCard: b.key === "cr_acls_card" || b.key === "cr_both_cards" });
            }}
          >
            {current === mine?.key ? "This is your bundle" : "Choose this bundle"}
          </Button>
        ) : null}
        {choose.error ? <p className="text-destructive" role="alert">{choose.error.message}</p> : null}
        {!canBuy ? <p className="text-xs text-muted-foreground">Sign in to Code Ready to choose your bundle and pay, in instalments or all at once.</p> : null}
      </CardContent>
    </Card>
  );
}
