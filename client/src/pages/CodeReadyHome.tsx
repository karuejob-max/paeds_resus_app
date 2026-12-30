import { Loader2, CheckCircle2, Circle, CircleDot, ExternalLink, Upload } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { trpc } from "@/lib/trpc";
import { CodeReadySwitchCard } from "@/components/CodeReadySwitchCard";
import { CodeReadyPayCard } from "@/components/CodeReadyPayCard";
import { CodeReadyHandsOnCard, CodeReadyStepsCard } from "@/components/CodeReadyHandsOn";
import { CodeReadyAddOns } from "@/components/CodeReadyAddOns";
import { CodeReadyHowItWorks } from "@/components/CodeReadyHowItWorks";
import NotFound from "@/pages/NotFound";
import { homeAction, homeProgress } from "@shared/code-ready-home";

const kes = (n: number) => `KES ${n.toLocaleString("en-KE")}`;

/**
 * The signed-in Code Ready home: the next action first, then the progress line. Payment sits with the step
 * it opens. CODE_READY_PAGES_OPEN=false on the server hides it from everyone but admins.
 */
export default function CodeReadyHome() {
  const utils = trpc.useUtils();
  const gate = trpc.codeReady.pagesOpen.useQuery(undefined, { retry: false });
  const open = !!gate.data?.open;
  const me = trpc.codeReady.me.useQuery(undefined, { retry: false, enabled: open });
  const steps = trpc.codeReady.mySteps.useQuery(undefined, { retry: false, enabled: open });
  const offer = trpc.codeReady.switchOffer.useQuery(undefined, { retry: false, enabled: open });
  const choose = trpc.codeReady.choosePathway.useMutation({ onSuccess: () => { void utils.codeReady.me.invalidate(); void utils.codeReady.mySteps.invalidate(); } });

  if (gate.isLoading) return <Spinner />;
  if (!open) return <NotFound />;
  if (me.isLoading || steps.isLoading || offer.isLoading) return <Spinner />;
  const data = me.data;
  if (!data) return <Spinner />;
  if (!data.enrolled) {
    return (
      <div className="mx-auto max-w-2xl space-y-4 p-4">
        <h1 className="text-2xl font-semibold">Code Ready</h1>
        <p className="text-sm text-muted-foreground">Choose one starting point. You keep one Paeds Resus account and one dashboard, and BLS-only can be upgraded to Code Ready later.</p>
        <TeamBenefitBanner />
        <div className="grid gap-3 sm:grid-cols-2">
          <Card className="border-primary"><CardHeader><CardTitle className="text-base">Code Ready — recommended</CardTitle><CardDescription>BLS + ACLS training for KES 7,000, paid as you progress. Optional AHA BLS and ACLS eCards are selected later.</CardDescription></CardHeader><CardContent><Button disabled={choose.isPending} onClick={() => choose.mutate({ pathway: "code_ready" })}>Start Code Ready</Button></CardContent></Card>
          <Card><CardHeader><CardTitle className="text-base">BLS only</CardTitle><CardDescription>BLS training plus AHA BLS eCard processing for KES 7,500 in three KES 2,500 payments.</CardDescription></CardHeader><CardContent><Button variant="outline" disabled={choose.isPending} onClick={() => choose.mutate({ pathway: "bls_only" })}>Start BLS only</Button></CardContent></Card>
        </div>
        {choose.error ? <p className="text-sm text-destructive" role="alert">{choose.error.message}</p> : null}
        <p className="text-sm">Looking for the free public simulations? <a className="font-semibold underline" href="/code-ready-community">Open Code Ready Community</a>.</p>
      </div>
    );
  }

  const list = steps.data ?? [];
  // A NERP or IERP learner who has not switched cannot pay here, so the switch comes first.
  const switching = offer.data?.status === "available" || offer.data?.status === "check";
  const input = { paidKes: data.paidKes, features: data.features, hasTeam: !!data.team, steps: list, pathway: data.pathway };
  const action = homeAction(input);
  const legacyPay = data.legacy?.pay ?? null;
  const payText = data.legacy ? legacyPay?.wording : data.nextStep;
  const nextAmount = data.pathway === "bls_only" ? (data.paidKes < 7500 ? Math.min(2500, 7500 - data.paidKes) : 0) : undefined;
  const payRange = legacyPay ?? (nextAmount ? { minKes: nextAmount, suggestedKes: nextAmount, balanceKes: data.totalKes - data.paidKes } : undefined);
  const payCard = payText && !data.reconciliation?.financiallyAmbiguous ? (
    <CodeReadyPayCard key={data.paidKes} nextStepText={payText} paidKes={data.paidKes} range={payRange}
      teamRewards={data.rewards}
      onPaid={() => { utils.codeReady.me.invalidate(); utils.codeReady.mySteps.invalidate(); }} />
  ) : null;
  const paymentBeforeAction = !switching && action.kind !== "pay" ? payCard : null;

  return (
    <div className="mx-auto max-w-2xl space-y-4 p-4">
      <h1 className="text-2xl font-semibold">Code Ready</h1>
      {data.reconciliation?.financiallyAmbiguous ? <ReconciliationReviewCard /> : data.legacy ? <LegacyAgreementSummary /> : null}
      {data.pathway === "bls_only" ? <details className="rounded-lg border bg-card p-3">
        <summary className="cursor-pointer text-sm font-medium">BLS-only pathway details</summary>
        <div className="mt-3 space-y-3 text-sm">
          <p>Three KES 2,500 payments cover BLS training and AHA BLS eCard processing. You can upgrade this same account to the recommended Code Ready BLS + ACLS pathway at any time.</p>
          <Button variant="outline" disabled={choose.isPending} onClick={() => choose.mutate({ pathway: "code_ready" })}>Upgrade to Code Ready</Button>
        </div>
      </details> : null}
      {data.sponsoredBy ? <p className="text-sm text-muted-foreground" data-testid="sponsored-by">{data.sponsoredBy}</p> : null}
      <details className="rounded-lg border bg-card p-3">
        <summary className="cursor-pointer text-sm font-medium">Team support and rewards</summary>
        <div className="mt-3"><TeamBenefitBanner rewards={data.rewards} /></div>
      </details>
      {paymentBeforeAction ? <section aria-label="Your next required payment">{paymentBeforeAction}</section> : null}

      <section aria-label="Your next step" data-testid="next-step-section" className="space-y-4">
        {switching ? <CodeReadySwitchCard /> : action.kind === "pay" ? payCard : action.kind === "team" ? (
          <Next title="Share your link" detail="Everyone who joins through your link is in your team. Send it to your colleagues." href="/code-ready/team" cta="Open your team" />
        ) : action.kind === "step" ? (
          action.step.key === "hands-on" ? <CodeReadyHandsOnCard /> : <Next title={action.step.label} detail="Your next step." href={action.step.href} cta="Continue" />
        ) : (
          <Next title="Your steps are done" detail="Your ResusPass shows what you hold and when it expires." href="/resuspass" cta="Open my ResusPass" />
        )}
      </section>

      <ol aria-label="Your progress" className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
        {homeProgress(input).map((s) => (
          <li key={s.label} className={`flex items-center gap-1 ${s.current ? "font-semibold" : s.done ? "" : "text-muted-foreground"}`} aria-current={s.current ? "step" : undefined}>
            {s.done ? <CheckCircle2 className="h-4 w-4 text-primary" aria-label="Done" /> : s.current ? <CircleDot className="h-4 w-4 text-primary" aria-label="Now" /> : <Circle className="h-4 w-4" aria-label="Not done" />}
            {s.label}
          </li>
        ))}
      </ol>

      {data.pathway === "bls_only" ? <details className="rounded-lg border bg-card p-3">
        <summary className="cursor-pointer text-sm font-medium">BLS-only pathway details</summary>
        <div className="mt-3 space-y-3 text-sm">
          <p>Three KES 2,500 payments cover BLS training and AHA BLS eCard processing. You can upgrade this same account to the recommended Code Ready BLS + ACLS pathway at any time.</p>
          <Button variant="outline" disabled={choose.isPending} onClick={() => choose.mutate({ pathway: "code_ready" })}>Upgrade to Code Ready</Button>
        </div>
      </details> : null}
      {data.sponsoredBy ? <p className="text-sm text-muted-foreground" data-testid="sponsored-by">{data.sponsoredBy}</p> : null}
      <details className="rounded-lg border bg-card p-3">
        <summary className="cursor-pointer text-sm font-medium">Team support and rewards</summary>
        <div className="mt-3"><TeamBenefitBanner rewards={data.rewards} /></div>
      </details>
      {data.team ? (
        <details className="rounded-lg border bg-card p-3">
          <summary className="cursor-pointer text-sm font-medium">Team and sessions</summary>
          <Card className="mt-3">
          <CardHeader>
            <CardTitle className="text-base">{data.team.team.name}</CardTitle>
            <CardDescription>{data.teamLine}</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex flex-wrap gap-2"><Button asChild variant="outline"><a href="/code-ready/team">Team, sessions and invite link</a></Button><Button asChild variant="outline"><a href="/code-ready/board">Ward board</a></Button></div>
          </CardContent>
          </Card>
        </details>
      ) : null}
      <details className="rounded-lg border bg-card p-3">
        <summary className="cursor-pointer text-sm font-medium">How Code Ready works</summary>
        <div className="mt-3"><CodeReadyHowItWorks showTotal={false} /></div>
      </details>
      <details className="rounded-lg border bg-card p-3">
        <summary className="cursor-pointer text-sm font-medium">All steps, evidence, ResusPass and AHA eCards</summary>
        <div className="mt-3 space-y-4">
          {data.aclsBridge ? <AclsBridgeCard bridge={data.aclsBridge} onSaved={() => { void utils.codeReady.me.invalidate(); }} /> : null}
          <CodeReadyStepsCard />
          {data.team && !(action.kind === "step" && action.step.key === "hands-on") ? <CodeReadyHandsOnCard /> : null}
          <p className="text-sm"><a className="underline" href="/resuspass">My ResusPass and gate passes</a></p>
          <CodeReadyAddOns canBuy={data.paidKes > 0} />
        </div>
      </details>
    </div>
  );
}

function TeamBenefitBanner({ rewards }: { rewards?: { perColleagueKes: number; capKes: number; qualifyingKes: number; colleaguesCredited: number; earnedKes: number } }) {
  const progress = rewards && rewards.colleaguesCredited > 0
    ? ` You have ${rewards.colleaguesCredited} qualifying colleague${rewards.colleaguesCredited === 1 ? "" : "s"} and ${rewards.earnedKes > 0 ? `earned ${kes(rewards.earnedKes)} credit` : "started your progress"}.`
    : "";
  return (
    <Card className="border-primary/30 bg-primary/5">
      <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="text-sm">
          <p className="font-semibold">Train with your team and unlock more.</p>
          <p className="mt-1 text-muted-foreground">Each colleague who pays {kes(rewards?.qualifyingKes ?? 3000)} can reduce your balance by {kes(rewards?.perColleagueKes ?? 500)}, up to {kes(rewards?.capKes ?? 3500)}. Two colleagues unlock free PALS; five add NRP.{progress}</p>
        </div>
        <Button asChild size="sm" variant="outline"><a href="/code-ready/team">Invite your team</a></Button>
      </CardContent>
    </Card>
  );
}

function ReconciliationReviewCard() {
  return <Card className="border-amber-400 bg-amber-50/60" role="status">
    <CardHeader><CardTitle className="text-base">Account review required — payment paused</CardTitle><CardDescription>We found older programme or payment records that affect your balance. Your learning evidence has not been removed.</CardDescription></CardHeader>
    <CardContent className="space-y-2 text-sm"><p>Please do not make another payment until our team confirms your pathway and balance.</p><p>Contact support and mention: <strong>Code Ready account review</strong>.</p></CardContent>
  </Card>;
}

function LegacyAgreementSummary() {
  return <Card className="border-indigo-200 bg-indigo-50/40">
    <CardHeader><CardTitle className="text-base">Your previous programme agreement is being carried forward</CardTitle><CardDescription>This is a transferred IERP/NERP agreement, not a new Code Ready price.</CardDescription></CardHeader>
    <CardContent className="text-sm"><p>Your balance and AHA ACLS-card choice are shown below. We keep your previous records and do not ask you to repeat completed work.</p></CardContent>
  </Card>;
}

function Next({ title, detail, href, cta }: { title: string; detail: string; href: string; cta: string }) {
  return (
    <Card className="border-primary">
      <CardHeader>
        <CardTitle className="text-lg">{title}</CardTitle>
        <CardDescription>{detail}</CardDescription>
      </CardHeader>
      <CardContent>
        <Button asChild><a href={href}>{cta}</a></Button>
      </CardContent>
    </Card>
  );
}

function Spinner() {
  return <div className="flex min-h-[40vh] items-center justify-center"><Loader2 className="h-6 w-6 animate-spin" aria-label="Loading" /></div>;
}

type BridgeAttempt = { id: number; attemptNumber: number; score: number; passMark: number; passed: boolean; weakAreas: string[]; status: string; hasScoreEvidence: boolean; hasCompletionEvidence: boolean; createdAt: Date };
type BridgeData = { passMark: number; unlimitedAttempts: boolean; externalCourseUrl: string; nextPaymentKes: number | null; status: string; externalEmail: string | null; videoPreworkCompleted: boolean; selfAssessmentStarted: boolean; attempts: BridgeAttempt[] } | null;

function AclsBridgeCard({ bridge, onSaved }: { bridge: NonNullable<BridgeData>; onSaved: () => void }) {
  const [email, setEmail] = useState(bridge.externalEmail ?? "");
  const [score, setScore] = useState("");
  const [weakAreas, setWeakAreas] = useState<string[]>([]);
  const [scoreFile, setScoreFile] = useState<File | null>(null);
  const [completionFile, setCompletionFile] = useState<File | null>(null);
  const start = trpc.codeReady.startAclsBridge.useMutation({ onSuccess: onSaved });
  const submit = trpc.codeReady.submitAclsBridgeAttempt.useMutation({ onSuccess: () => { onSaved(); setScore(""); setScoreFile(null); setCompletionFile(null); } });
  const toggle = (area: string) => setWeakAreas((current) => current.includes(area) ? current.filter((x) => x !== area) : [...current, area]);
  const saveStart = () => start.mutate({ externalEmail: email || undefined, selfAssessmentStarted: true });
  const readFile = async (file: File) => new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = reject; reader.readAsDataURL(file); });
  const submitAttempt = async () => {
    const documents = [] as Array<{ documentType: "score" | "completion"; fileName: string; contentType: "application/pdf" | "image/jpeg" | "image/png"; dataBase64: string }>;
    for (const [documentType, file] of [["score", scoreFile], ["completion", completionFile]] as const) {
      if (!file) continue;
      if (!["application/pdf", "image/jpeg", "image/png"].includes(file.type) || file.size > 10 * 1024 * 1024) return;
      documents.push({ documentType, fileName: file.name, contentType: file.type as "application/pdf" | "image/jpeg" | "image/png", dataBase64: await readFile(file) });
    }
    submit.mutate({ externalEmail: email || undefined, score: Number(score), weakAreas: weakAreas as ("rhythm_recognition" | "pharmacology" | "general_concepts" | "other")[], idempotencyKey: `${Date.now()}-${Math.random().toString(36).slice(2)}`, videoPreworkCompleted: true, selfAssessmentStarted: true, documents });
  };
  return <Card className="border-indigo-200 bg-indigo-50/40" data-testid="acls-bridge-card">
    <CardHeader><CardTitle className="text-lg">Prepare for ACLS while you save</CardTitle><CardDescription>This free AHA preparation is complementary evidence, not paid Paeds Resus ACLS completion or an AHA card.</CardDescription></CardHeader>
    <CardContent className="space-y-4 text-sm">
      <div className="rounded-lg border border-indigo-200 bg-white p-3"><p className="font-semibold">What your next KES 2,000 payment unlocks</p><p className="mt-1">The structured Paeds Resus ACLS pathway: localised guidance, progress tracking, formative checks, preparation support, evidence record and access to the next Code Ready stage.</p><p className="mt-2 font-medium">The payment remains required before Paeds Resus ACLS coursework and simulations open.</p></div>
      <ol className="list-decimal space-y-2 pl-5"><li><a className="font-semibold underline" href="https://elearning.heart.org/" target="_blank" rel="noreferrer" onClick={saveStart}>Open official AHA eLearning video pre-work <ExternalLink className="inline h-3 w-3" /></a></li><li>After the videos, complete the pre-course self-assessment. The usual reference pass mark is <strong>70%</strong>; attempts are unlimited.</li><li>Return here to record each score, weak areas and evidence.</li></ol>
      <div><label className="font-medium" htmlFor="acls-external-email">Email used on AHA eLearning</label><input id="acls-external-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} onBlur={saveStart} placeholder="May differ from your Paeds Resus email" className="mt-1 h-10 w-full rounded-md border bg-white px-3" /></div>
      <div className="grid gap-3 sm:grid-cols-2"><div><label className="font-medium" htmlFor="acls-score">Latest score (%)</label><input id="acls-score" type="number" min="0" max="100" value={score} onChange={(e) => setScore(e.target.value)} className="mt-1 h-10 w-full rounded-md border bg-white px-3" /></div><div><span className="font-medium">Weak areas</span><div className="mt-2 flex flex-wrap gap-2">{[["rhythm_recognition", "Rhythm recognition"], ["pharmacology", "Pharmacology"], ["general_concepts", "General concepts"], ["other", "Other"]].map(([value, label]) => <label key={value} className="flex items-center gap-1 text-xs"><input type="checkbox" checked={weakAreas.includes(value)} onChange={() => toggle(value)} />{label}</label>)}</div></div></div>
      <div className="grid gap-3 sm:grid-cols-2"><label className="rounded-md border border-dashed bg-white p-3 text-xs"><Upload className="mr-1 inline h-3 w-3" />Score screenshot/PDF<input type="file" accept="application/pdf,image/jpeg,image/png" className="mt-2 block w-full text-xs" onChange={(e) => setScoreFile(e.target.files?.[0] ?? null)} /></label><label className="rounded-md border border-dashed bg-white p-3 text-xs"><Upload className="mr-1 inline h-3 w-3" />Completion certificate/evidence<input type="file" accept="application/pdf,image/jpeg,image/png" className="mt-2 block w-full text-xs" onChange={(e) => setCompletionFile(e.target.files?.[0] ?? null)} /></label></div>
      <Button type="button" disabled={submit.isPending || !score || Number(score) < 0 || Number(score) > 100} onClick={() => void submitAttempt()}>{submit.isPending ? "Saving…" : "Save this attempt"}</Button>
      <p className="text-xs text-muted-foreground">{bridge.attempts.length ? `${bridge.attempts.length} attempt${bridge.attempts.length === 1 ? "" : "s"} recorded. Your best score is ${Math.max(...bridge.attempts.map((a: BridgeAttempt) => a.score), 0)}%.` : "No attempts recorded yet. You may retry as many times as needed."} Evidence is reviewable and does not by itself certify clinical competence.</p>
    </CardContent>
  </Card>;
}
