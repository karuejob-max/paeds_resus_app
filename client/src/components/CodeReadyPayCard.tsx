import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { trpc } from "@/lib/trpc";
import { CODE_READY_TOTAL_KES, nextStep } from "@shared/code-ready-pricing";

const kes = (n: number) => `KES ${n.toLocaleString("en-KE")}`;

type PayRange = { minKes: number; suggestedKes: number; balanceKes: number };
type TeamRewards = { perColleagueKes: number; capKes: number; qualifyingKes: number };

/** `range` is for a learner who switched from NERP or IERP: any amount towards their own total. */
export function CodeReadyPayCard({ nextStepText, paidKes, sponsoredKes = 0, range, teamRewards, onPaid }: { nextStepText: string; paidKes: number; sponsoredKes?: number; range?: PayRange; teamRewards?: TeamRewards; onPaid: () => void }) {
  const [phone, setPhone] = useState("");
  const [paymentId, setPaymentId] = useState<number | null>(null);
  const pay = trpc.codeReady.pay.useMutation({ onSuccess: (r) => setPaymentId(r.paymentId) });
  const status = trpc.codeReady.paymentStatus.useQuery(
    { paymentId: paymentId ?? 0 },
    { enabled: paymentId !== null, refetchInterval: (q) => (q.state.data && q.state.data.status !== "pending" ? false : 4000) },
  );
  const balance = range?.balanceKes ?? CODE_READY_TOTAL_KES - paidKes;
  const stepKes = range?.suggestedKes ?? nextStep(paidKes)?.amountKes ?? balance;
  const minKes = range?.minKes ?? stepKes;
  const [amount, setAmount] = useState(String(stepKes));
  const amountKes = Number(amount);
  const amountOk = Number.isInteger(amountKes) && amountKes >= minKes && amountKes <= balance;
  const state = paymentId === null ? null : status.data?.status ?? "pending";
  useEffect(() => {
    if (state === "completed") onPaid();
  }, [state]); // eslint-disable-line react-hooks/exhaustive-deps
  const send = () => { setPaymentId(null); pay.mutate({ phoneNumber: phone, amountKes }); };
  const busy = pay.isPending || state === "pending";
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{nextStepText}</CardTitle>
        <CardDescription>{paidKes > 0 ? `You have paid ${kes(paidKes)}.` : "Pay by M-Pesa."}{sponsoredKes > 0 ? ` Sponsorship covers ${kes(sponsoredKes)} separately from your payments.` : ""}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        <Label htmlFor="mpesa-phone">M-Pesa number</Label>
        <Input id="mpesa-phone" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0712 345 678" />
        <Label htmlFor="mpesa-amount">Amount (KES)</Label>
        <Input id="mpesa-amount" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ""))} />
        <p className="text-xs text-muted-foreground">{range ? `Pay any amount from ${kes(minKes)} to ${kes(balance)}.` : stepKes >= balance ? `${kes(balance)} is left to pay.` : paidKes > 0 ? `Pay ${kes(stepKes)} for this step, or more, up to ${kes(balance)}.` : `Pay ${kes(stepKes)} for this step, or more if you wish.`}</p>
        <div className="flex flex-wrap gap-2">
          <Button onClick={send} disabled={phone.trim().length < 9 || !amountOk || busy}>{amountKes === stepKes ? "Pay this step" : amountOk ? `Pay ${kes(amountKes)}` : "Pay"}</Button>
          {stepKes < balance && amountKes !== balance ? <Button variant="ghost" onClick={() => setAmount(String(balance))}>Pay everything{paidKes > 0 ? ` (${kes(balance)})` : ""}</Button> : null}
        </div>
        <div className="rounded-md border border-primary/20 bg-primary/5 p-3 text-xs">
          <p className="font-medium">Have colleagues joining?</p>
          <p className="mt-1 text-muted-foreground">Each qualifying colleague who pays {kes(teamRewards?.qualifyingKes ?? 3000)} can reduce your balance by {kes(teamRewards?.perColleagueKes ?? 500)}, up to {kes(teamRewards?.capKes ?? 3500)}.</p>
          <a className="mt-1 inline-block font-medium underline" href="/code-ready/team">See team rewards and invite colleagues</a>
        </div>
        {state === "pending" ? <p className="text-sm">Check your phone and enter your M-Pesa PIN.</p> : null}
        {state === "completed" ? <p className="text-sm">Payment received.</p> : null}
        {state === "failed" ? <p className="text-sm text-destructive">That payment did not go through. Try again, or contact support if M-Pesa took the money.</p> : null}
        {pay.error ? <p className="text-sm text-destructive" role="alert">{pay.error.message}</p> : null}
        <p className="text-xs text-muted-foreground">By paying you accept the <a className="underline" href="/terms">Terms of Use</a>.</p>
      </CardContent>
    </Card>
  );
}
