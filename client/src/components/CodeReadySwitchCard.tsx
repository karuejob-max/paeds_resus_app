import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { trpc } from "@/lib/trpc";

const kes = (n: number) => `KES ${n.toLocaleString("en-KE")}`;

/** True once a NERP or IERP learner has switched, so the old page stops offering payment. */
export function useHasSwitched(): boolean {
  return trpc.codeReady.switchOffer.useQuery(undefined, { retry: false }).data?.status === "switched";
}

/**
 * The switch from NERP or IERP to Code Ready. Shows nothing to anyone who is not on those programmes or has not
 * been offered the switch yet.
 */
export function CodeReadySwitchCard() {
  const utils = trpc.useUtils();
  const offer = trpc.codeReady.switchOffer.useQuery(undefined, { retry: false });
  const [keep, setKeep] = useState(true);
  const move = trpc.codeReady.switch.useMutation({
    onSuccess: () => Promise.all([utils.codeReady.switchOffer.invalidate(), utils.codeReady.me.invalidate()]),
  });
  const data = offer.data;
  if (!data) return null;

  if (data.status === "switched") {
    if (window.location.pathname.startsWith("/code-ready")) return null;
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-base">You are on Code Ready</CardTitle>
          <CardDescription>Everything you paid counts. Pay any balance on your Code Ready page.</CardDescription>
        </CardHeader>
        <CardContent><Button asChild><a href="/code-ready/team">Open Code Ready</a></Button></CardContent>
      </Card>
    );
  }

  if (data.status === "check") {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Moving you to Code Ready</CardTitle>
          <CardDescription>We need to check your record before you switch. Contact us and we will sort it out. Nothing changes until then.</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  const chosen = keep || !data.drop ? data.keep : data.drop;
  const option = (value: boolean, title: string, total: number) => (
    <label className="flex cursor-pointer items-start gap-2 rounded border p-2">
      <input type="radio" name="code-ready-card" className="mt-1" checked={(keep || !data.drop) === value} onChange={() => setKeep(value)} />
      <span><span className="font-medium">{title}</span><br /><span className="text-muted-foreground">{kes(total)} in total</span></span>
    </label>
  );
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Switch to Code Ready</CardTitle>
        <CardDescription>You have paid {kes(data.paidKes)}. All of it counts, and nothing you have open closes.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <p>Code Ready adds your ward team, team simulations, the hands-on day and your ResusPass.</p>
        <fieldset className="space-y-2">
          <legend className="sr-only">AHA ACLS eCard</legend>
          {option(true, "Keep the AHA ACLS eCard", data.keep.owedKes)}
          {data.drop ? option(false, "Without the AHA ACLS eCard", data.drop.owedKes) : null}
        </fieldset>
        {data.deadline ? (
          <p data-testid="switch-deadline">
            Your price with the AHA ACLS card is {kes(data.keep.owedKes)} if you pay it in full by <strong>{new Date(data.deadline).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Nairobi" })}</strong> (six months after your first payment). After that date what is left moves to the standard {kes(data.standardWithCardKes)}. There is no monthly minimum.
          </p>
        ) : (
          <p>The AHA ACLS card is {kes(data.keep.owedKes)} in total at today's prices.</p>
        )}
        <p>The AHA BLS card was never part of your plan. Your Paeds Resus BLS certificate stays free; if you also want the AHA BLS card, add it for the standard price on your Code Ready page.</p>
        <p>
          {chosen.balanceKes > 0 ? `${kes(chosen.balanceKes)} left to pay, in any amounts.` : "Nothing more to pay."}
          {chosen.creditKes > 0 ? ` ${kes(chosen.creditKes)} stays as credit on your account.` : ""}
        </p>
        <Button
          disabled={move.isPending}
          onClick={() => {
            if (window.confirm("Switch to Code Ready? After switching you pay on the Code Ready page, not here.")) move.mutate({ keepsAclsCard: keep || !data.drop });
          }}
        >
          Switch to Code Ready
        </Button>
        {move.error ? <p className="text-destructive" role="alert">{move.error.message}</p> : null}
      </CardContent>
    </Card>
  );
}
