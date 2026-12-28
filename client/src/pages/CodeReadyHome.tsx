import { Loader2, CheckCircle2, Circle, CircleDot } from "lucide-react";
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

  if (gate.isLoading) return <Spinner />;
  if (!open) return <NotFound />;
  if (me.isLoading || steps.isLoading || offer.isLoading) return <Spinner />;
  if (!me.data) {
    return (
      <div className="mx-auto max-w-2xl space-y-4 p-4">
        <h1 className="text-2xl font-semibold">Code Ready</h1>
        <Card className="border-emerald-200 bg-emerald-50/60 dark:border-emerald-900 dark:bg-emerald-950/20">
          <CardHeader>
            <CardTitle className="text-base">Free Code Ready Community sessions</CardTitle>
            <CardDescription>Join upcoming BLS and ACLS readiness simulations without first enrolling in paid Code Ready.</CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild variant="outline"><a href="/code-ready-community">Browse free community sessions</a></Button>
          </CardContent>
        </Card>
        <p className="text-center text-sm text-muted-foreground">Paid Code Ready steps will appear here when your account is enrolled.</p>
      </div>
    );
  }

  const data = me.data;
  const list = steps.data ?? [];
  // A NERP or IERP learner who has not switched cannot pay here, so the switch comes first.
  const switching = offer.data?.status === "available" || offer.data?.status === "check";
  const input = { paidKes: data.paidKes, features: data.features, hasTeam: !!data.team, steps: list };
  const action = homeAction(input);
  const legacyPay = data.legacy?.pay ?? null;
  const payText = data.legacy ? legacyPay?.wording : data.nextStep;
  const payCard = payText ? (
    <CodeReadyPayCard key={data.paidKes} nextStepText={payText} paidKes={data.paidKes} range={legacyPay ?? undefined}
      onPaid={() => { utils.codeReady.me.invalidate(); utils.codeReady.mySteps.invalidate(); }} />
  ) : null;

  return (
    <div className="mx-auto max-w-2xl space-y-4 p-4">
      <h1 className="text-2xl font-semibold">Code Ready</h1>
      {data.sponsoredBy && <p className="text-sm text-muted-foreground" data-testid="sponsored-by">{data.sponsoredBy}</p>}

      <Card className="border-emerald-200 bg-emerald-50/60 dark:border-emerald-900 dark:bg-emerald-950/20">
        <CardHeader>
          <CardTitle className="text-base">Free Code Ready Community sessions</CardTitle>
          <CardDescription>See upcoming sessions, register with your saved participant details, and keep your community learning separate from paid Code Ready progress.</CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild variant="outline"><a href="/code-ready-community">Browse community sessions</a></Button>
        </CardContent>
      </Card>

      <section aria-label="Your next step" className="space-y-4">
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

      {/* A switched learner can still owe money after everything they need is open. */}
      {!switching && action.kind !== "pay" && legacyPay ? payCard : null}

      {data.team ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{data.team.team.name}</CardTitle>
            <CardDescription>{data.teamLine}</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex flex-wrap gap-2"><Button asChild variant="outline"><a href="/code-ready/team">Team, sessions and invite link</a></Button><Button asChild variant="outline"><a href="/code-ready/board">Ward board</a></Button></div>
          </CardContent>
        </Card>
      ) : null}
      <details className="rounded-lg border bg-card p-3">
        <summary className="cursor-pointer text-sm font-medium">How Code Ready works</summary>
        <div className="mt-3"><CodeReadyHowItWorks showTotal={false} /></div>
      </details>
      <details className="rounded-lg border bg-card p-3">
        <summary className="cursor-pointer text-sm font-medium">All my steps, ResusPass and AHA eCards</summary>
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
