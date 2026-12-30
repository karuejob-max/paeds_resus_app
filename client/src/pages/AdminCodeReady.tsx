import { useMemo, useState } from "react";
import { Eye, RefreshCw } from "lucide-react";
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
  const [reconciliationSearch, setReconciliationSearch] = useState("");
  const [reconciliationStatus, setReconciliationStatus] = useState("all");
  const reconciliation = trpc.codeReady.adminReconciliation.useQuery(
    { status: reconciliationStatus as "all" | "clear" | "completion_access_overlap" | "legacy_review" | "payment_mismatch" | "manual_reconciliation_required", limit: 200 },
    { staleTime: 15_000 },
  );
  const reconciliationRows = (reconciliation.data?.rows ?? []).filter((row) => {
    const needle = reconciliationSearch.trim().toLowerCase();
    if (!needle) return true;
    return String(row.userId).includes(needle)
      || row.name.toLowerCase().includes(needle)
      || (row.email ?? "").toLowerCase().includes(needle);
  });

  const statusLabel = (status: string) => status.replaceAll("_", " ");
  const statusVariant = (status: string): "default" | "secondary" | "destructive" | "outline" => {
    if (status === "payment_mismatch" || status === "manual_reconciliation_required") return "destructive";
    if (status === "legacy_review" || status === "completion_access_overlap") return "secondary";
    return "outline";
  };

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
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <CardTitle className="text-base">Read-only learner reconciliation</CardTitle>
              <CardDescription>Review conflicting Code Ready commercial and training evidence before staff take any action. This screen cannot change payment or learner records.</CardDescription>
            </div>
            <Button variant="outline" size="sm" onClick={() => reconciliation.refetch()} disabled={reconciliation.isFetching}>
              <RefreshCw className={`mr-2 h-4 w-4 ${reconciliation.isFetching ? "animate-spin" : ""}`} /> Refresh
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <Input className="max-w-sm" placeholder="Search learner, email or user ID" value={reconciliationSearch} onChange={(event) => setReconciliationSearch(event.target.value)} />
            <select className="h-10 rounded-md border bg-background px-3 text-sm" value={reconciliationStatus} onChange={(event) => setReconciliationStatus(event.target.value)} aria-label="Reconciliation status">
              <option value="all">All statuses</option>
              <option value="payment_mismatch">Payment mismatch</option>
              <option value="legacy_review">Legacy review</option>
              <option value="completion_access_overlap">Completion/access overlap</option>
              <option value="manual_reconciliation_required">Manual reconciliation required</option>
              <option value="clear">Clear</option>
            </select>
            <span className="text-xs text-muted-foreground">Showing up to 200 recently updated Code Ready enrolments.</span>
          </div>
          {reconciliation.error ? <p className="text-sm text-destructive" role="alert">Could not load reconciliation: {reconciliation.error.message}</p> : null}
          {reconciliation.isLoading ? <p className="text-sm text-muted-foreground">Loading reconciliation projection…</p> : null}
          {!reconciliation.isLoading && !reconciliation.error && reconciliationRows.length === 0 ? <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">No learners match this filter.</p> : null}
          {reconciliationRows.length > 0 ? (
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full min-w-[980px] text-left text-sm">
                <thead className="bg-muted/40 text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="p-3">Learner</th>
                    <th className="p-3">Status</th>
                    <th className="p-3">Payment</th>
                    <th className="p-3">Evidence</th>
                    <th className="p-3">Why flagged</th>
                  </tr>
                </thead>
                <tbody>
                  {reconciliationRows.map((row) => {
                    const sources = row.reconciliation.sources;
                    const evidence = sources.directCourseEvidence.bls + sources.directCourseEvidence.acls
                      + sources.externalEvidence.bls + sources.externalEvidence.acls
                      + sources.certificates.bls + sources.certificates.acls;
                    return (
                      <tr key={row.userId} className="border-t align-top">
                        <td className="p-3">
                          <div className="font-medium">{row.name}</div>
                          <div className="text-xs text-muted-foreground">{row.email ?? "No email"} · ID {row.userId}</div>
                          <div className="mt-1 text-xs text-muted-foreground">{row.pathway} · {row.source ?? "direct"}</div>
                        </td>
                        <td className="p-3">
                          <Badge variant={statusVariant(row.reconciliation.status)}>{statusLabel(row.reconciliation.status)}</Badge>
                          <div className={`mt-2 text-xs font-medium ${row.reconciliation.paymentAllowed ? "text-emerald-700" : "text-destructive"}`}>
                            Payment {row.reconciliation.paymentAllowed ? "allowed" : "paused"}
                          </div>
                        </td>
                        <td className="p-3 tabular-nums">
                          <div>Enrolment: {kes(sources.codeReadyPaidKes)}</div>
                          <div>Ledger: {kes(sources.paymentLedgerKes)}</div>
                          <div className="mt-1 text-xs text-muted-foreground">{sources.activeIerp ? "IERP active" : "No IERP"} · {sources.activeNerp ? "NERP active" : "No NERP"}</div>
                        </td>
                        <td className="p-3">
                          <div>{evidence} evidence record{evidence === 1 ? "" : "s"}</div>
                          <div className="text-xs text-muted-foreground">Direct BLS/ACLS: {sources.directCourseEvidence.bls}/{sources.directCourseEvidence.acls}</div>
                          <div className="text-xs text-muted-foreground">External: {sources.externalEvidence.bls}/{sources.externalEvidence.acls} · Certificates: {sources.certificates.bls}/{sources.certificates.acls}</div>
                        </td>
                        <td className="max-w-sm p-3 text-xs text-muted-foreground">
                          {row.reconciliation.reasons.length ? row.reconciliation.reasons.join(" ") : "No conflicting reason detected."}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : null}
        </CardContent>
      </Card>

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
