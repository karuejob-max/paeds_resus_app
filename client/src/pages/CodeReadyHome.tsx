import { Loader2, CheckCircle2, Circle, CircleDot } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { trpc } from "@/lib/trpc";
import { CodeReadySwitchCard } from "@/components/CodeReadySwitchCard";
import { CodeReadyPayCard } from "@/components/CodeReadyPayCard";
import { CodeReadyHandsOnCard, CodeReadyStepsCard } from "@/components/CodeReadyHandsOn";
import { CodeReadyAddOns } from "@/components/CodeReadyAddOns";
import { CodeReadyHowItWorks } from "@/components/CodeReadyHowItWorks";
import CodeReadyBonusPathways from "@/components/CodeReadyBonusPathways";
import ShareCommunityButton from "@/components/ShareCommunityButton";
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
  const nextAmount = data.pathway === "bls_only" ? (data.effectivePaidKes < 7500 ? Math.min(2500, 7500 - data.effectivePaidKes) : 0) : undefined;
  const payRange = legacyPay ?? (nextAmount ? { minKes: nextAmount, suggestedKes: nextAmount, balanceKes: Math.max(0, data.totalKes - data.effectivePaidKes) } : undefined);
  const payCard = payText && !data.reconciliation?.financiallyAmbiguous ? (
    <CodeReadyPayCard key={`${data.paidKes}-${data.sponsoredKes}`} nextStepText={payText} paidKes={data.paidKes} sponsoredKes={data.sponsoredKes} range={payRange}
      teamRewards={data.rewards}
      onPaid={() => { utils.codeReady.me.invalidate(); utils.codeReady.mySteps.invalidate(); }} />
  ) : null;
  const paymentBeforeAction = !switching && action.kind !== "pay" ? payCard : null;

  return (
    <div className="mx-auto max-w-2xl space-y-4 p-4">
      <h1 className="text-2xl font-semibold">Code Ready</h1>
      {data.sponsoredKes > 0 ? <Card className="border-emerald-300 bg-emerald-50/60" data-testid="code-ready-sponsorship-summary"><CardHeader><CardTitle className="text-base">Sponsored Code Ready access</CardTitle><CardDescription>Your sponsorship is separate from your cash payments.</CardDescription></CardHeader><CardContent className="space-y-1 text-sm"><p><strong>Covered by sponsorship:</strong> {kes(data.sponsoredKes)}</p><p><strong>Paid by you:</strong> {kes(data.paidKes)}</p><p><strong>Remaining learner balance:</strong> {kes(Math.max(0, data.totalKes - data.effectivePaidKes))}</p><p className="text-xs text-muted-foreground">Coursework, assessments, AHA evidence, simulation, and certificate safeguards still apply.</p></CardContent></Card> : null}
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

      <Card className="border-teal-200 bg-teal-50/60 dark:border-teal-900 dark:bg-teal-950/20" data-testid="code-ready-community-share">
        <CardHeader>
          <CardTitle className="text-base">Practise with your community</CardTitle>
          <CardDescription>Invite colleagues to the free Community Simulations. It is an easy starting point for a team before or alongside Code Ready.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <ShareCommunityButton compact />
          <p className="text-xs text-muted-foreground">Community registration is separate from your paid Code Ready account and does not replace any course or clinical gate.</p>
        </CardContent>
      </Card>

      <Card className="border-primary/30 bg-primary/5" data-testid="code-ready-referral-share">
        <CardHeader>
          <CardTitle className="text-base">Invite colleagues to Code Ready</CardTitle>
          <CardDescription>This is the link that can count toward your team rewards and PALS/NRP referral progress. Credit applies only when the colleague joins Code Ready and makes the qualifying payment.</CardDescription>
        </CardHeader>
        <CardContent><ShareCommunityButton compact mode="code_ready_referral" referralCode={data.refCode} /></CardContent>
      </Card>

      <CodeReadyBonusPathways />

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
          <p className="mt-1 text-muted-foreground">Each qualifying colleague who pays {kes(rewards?.qualifyingKes ?? 3000)} can reduce your Code Ready balance by {kes(rewards?.perColleagueKes ?? 500)}, up to {kes(rewards?.capKes ?? 3500)}. Two qualifying colleagues can unlock free Paeds Resus PALS learning and simulations; five can add Paeds Resus NRP learning and simulations. These are Paeds Resus certificates, not AHA provider courses or AHA eCards.{progress}</p>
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
