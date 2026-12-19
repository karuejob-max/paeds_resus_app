import { useMemo, useState } from "react";
import { Eye } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { CodeReadyCardOrdersAdmin } from "@/components/CodeReadyCardOrdersAdmin";
import { CodeReadyHandsOnAdmin } from "@/components/CodeReadyHandsOnAdmin";
import CodeReadyMovePanel from "@/components/CodeReadyMovePanel";
import CodeReadyFunnel from "@/components/CodeReadyFunnel";
import {
  CODE_READY_LADDER,
  CODE_READY_PUBLIC_WORDING,
  CODE_READY_REFERENCE_KES_PER_USD,
  CODE_READY_CARD_LABEL,
  cardAddOnKes,
  cardMarginKes,
  codeReadyMarginKes,
  codeReadyPriceList,
  ilspBothCardsAddOnKes,
  moveLegacyLearner,
  nextStep,
  type CodeReadyCard,
} from "@shared/code-ready-pricing";
import { trpc } from "@/lib/trpc";

const kes = (n: number) => `KES ${n.toLocaleString()}`;

/** Admin-only Code Ready page. The dollar rate, hands-on days and learner moves here are real. */
export default function AdminCodeReady() {
  const [rateText, setRateText] = useState(String(CODE_READY_REFERENCE_KES_PER_USD));
  const [paidText, setPaidText] = useState("2500");
  const [keepCard, setKeepCard] = useState(true);
  const [palsSite, setPalsSite] = useState(false);

  const saveRate = trpc.codeReady.adminSetCardRate.useMutation();
  const rate = Number(rateText);
  const rateOk = Number.isFinite(rate) && rate > 0;
  const paid = Math.max(0, Number(paidText) || 0);

  const view = useMemo(() => {
    if (!rateOk) return null;
    return {
      list: codeReadyPriceList(rate, { palsIssuingSiteAvailable: palsSite }),
      ilsp: ilspBothCardsAddOnKes(rate),
      move: moveLegacyLearner({ paidKes: paid, keepsAclsCard: keepCard }),
    };
  }, [rate, rateOk, palsSite, paid, keepCard]);

  const cards: CodeReadyCard[] = palsSite ? ["bls", "acls", "pals"] : ["bls", "acls"];
  const margin = codeReadyMarginKes();

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <header className="flex items-start gap-3 rounded-2xl border bg-background p-5 shadow-sm">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"><Eye className="h-6 w-6" /></div>
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Code Ready: prices and learners</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            The dollar rate, hands-on days and learner moves on this page are real.
            Try a different dollar rate to see how the card add-ons would move.
          </p>
        </div>
      </header>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Dollar rate</CardTitle>
          <CardDescription>The AHA eCard add-ons are priced in US dollars. The rate you save here sets the shillings shown to visitors and learners. NERP and IERP learners keep KES 15,000 whatever the rate.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-4 text-sm">
          <label className="flex items-center gap-2">KES per USD
            <Input className="w-28" inputMode="decimal" value={rateText} onChange={(e) => setRateText(e.target.value)} />
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={palsSite} onChange={(e) => setPalsSite(e.target.checked)} />
            I can issue AHA PALS through a site where I have secondary alignment
          </label>
          <Button size="sm" disabled={!rateOk || saveRate.isPending} onClick={() => saveRate.mutate({ kesPerUsd: rate, palsAvailable: palsSite })}>Save rate</Button>
          {!rateOk ? <Badge variant="destructive">Enter a rate above zero</Badge> : null}
          {saveRate.isSuccess ? <Badge variant="outline">Saved</Badge> : null}
          {saveRate.error ? <p className="text-destructive" role="alert">{saveRate.error.message}</p> : null}
        </CardContent>
      </Card>

      {view ? (
        <>
          <Card>
            <CardHeader><CardTitle className="text-base">Price list</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              {view.list.map((line) => (
                <div key={line.key} className="flex items-center justify-between gap-3 rounded-lg border p-3 text-sm">
                  <span>{line.label}</span>
                  <span className="font-semibold tabular-nums">{kes(line.priceKes)}</span>
                </div>
              ))}
              <p className="pt-1 text-xs text-muted-foreground">
                ILSP's both-cards add-on would match at {kes(view.ilsp)} (live today: KES 18,000, unchanged by this stage).
                The ACLS add-on is a single sale to a learner without a card; an AHA card still needs an AHA instructor to run the skills tests.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">What each card leaves for Paeds Resus</CardTitle>
              <CardDescription>Add-on price less AHA's real cost at this rate (eCard plus the required eBook).</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {cards.map((card) => (
                <div key={card} className="flex items-center justify-between gap-3 rounded-lg border p-3 text-sm">
                  <span>{CODE_READY_CARD_LABEL[card]} add-on {kes(cardAddOnKes(card, rate))}</span>
                  <span className="font-semibold tabular-nums">leaves {kes(cardMarginKes(card, rate))}</span>
                </div>
              ))}
              <p className="text-xs text-muted-foreground">A learner without a card: {kes(margin.totalKes)} less the instructor's {kes(margin.instructorKes)} leaves {kes(margin.keptKes)} (platform and M-Pesa costs not counted).</p>
            </CardContent>
          </Card>
        </>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Payment ladder</CardTitle>
          <CardDescription>Each online stage opens only when its payment arrives. Public line: "{CODE_READY_PUBLIC_WORDING}"</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {CODE_READY_LADDER.map((step) => (
            <div key={step.stage} className="rounded-lg border p-3 text-sm">
              <div className="flex items-center justify-between gap-3">
                <span className="font-medium">Step {step.stage}: {step.title}</span>
                <span className="tabular-nums">{kes(step.paymentKes)} (total {kes(step.cumulativeKes)})</span>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">Learner reads: "{step.nextStepWording}"</p>
            </div>
          ))}
        </CardContent>
      </Card>

      {view ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Moving an existing NERP or IERP learner</CardTitle>
            <CardDescription>Everything paid counts; nothing already opened closes. Fees stay non-refundable, so anything paid above 7,000 after dropping the card becomes credit.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex flex-wrap items-center gap-4">
              <label className="flex items-center gap-2">Paid so far (KES)
                <Input className="w-28" inputMode="numeric" value={paidText} onChange={(e) => setPaidText(e.target.value)} />
              </label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={keepCard} onChange={(e) => setKeepCard(e.target.checked)} /> Keeps the AHA ACLS card</label>
            </div>
            <p>Owes {kes(view.move.owedKes)} in total, balance {kes(view.move.balanceKes)}{view.move.creditKes ? `, credit ${kes(view.move.creditKes)}` : ""}. Stays open through step {view.move.openStage}.</p>
            <p className="text-xs text-muted-foreground">Next message to them: {nextStep(paid)?.wording ?? "Paid in full."}</p>
          </CardContent>
        </Card>
      ) : null}

      <CodeReadyCardOrdersAdmin />
      <CodeReadyFunnel />
      <CodeReadyHandsOnAdmin />
      <CodeReadyMovePanel />
    </div>
  );
}
