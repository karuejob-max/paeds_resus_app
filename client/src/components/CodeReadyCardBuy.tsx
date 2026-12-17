import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { trpc } from "@/lib/trpc";

/** Lets a signed-in Code Ready learner pay for one of the AHA eCards by M-Pesa. */
export function CodeReadyCardBuy({ cards }: { cards: { card: "bls" | "acls" | "pals"; label: string; kes: number }[] }) {
  const utils = trpc.useUtils();
  const [phone, setPhone] = useState("");
  const [orderId, setOrderId] = useState<number | null>(null);
  const mine = trpc.codeReady.myCards.useQuery(undefined, { retry: false });
  const order = trpc.codeReady.orderCard.useMutation({ onSuccess: (r) => setOrderId(r.orderId) });
  const status = trpc.codeReady.cardOrderStatus.useQuery(
    { orderId: orderId ?? 0 },
    { enabled: orderId !== null, refetchInterval: (q) => (q.state.data && q.state.data.status !== "pending" ? (void utils.codeReady.myCards.invalidate(), false) : 4000) },
  );
  if (!mine.data) return null;
  const state = orderId === null ? null : status.data?.status ?? "pending";
  const owned = new Map(mine.data.map((o) => [o.card, o.issued]));
  return (
    <div className="space-y-2 rounded border p-3">
      <Label htmlFor="ecard-phone">M-Pesa number, to add an eCard</Label>
      <Input id="ecard-phone" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0712 345 678" />
      <div className="flex flex-wrap gap-2">
        {cards.map((c) => owned.has(c.card) && !owned.get(c.card) ? (
          <p key={c.card} className="text-sm">{c.label.replace(" card", " eCard")}: paid, waiting to be issued.</p>
        ) : (
          <Button key={c.card} variant="outline" disabled={phone.trim().length < 9 || order.isPending || state === "pending"} onClick={() => { setOrderId(null); order.mutate({ card: c.card, phoneNumber: phone }); }}>
            Pay KES {c.kes.toLocaleString("en-KE")} for the {c.label.replace(" card", " eCard")}
          </Button>
        ))}
      </div>
      {state === "pending" ? <p className="text-sm">Check your phone and enter your M-Pesa PIN.</p> : null}
      {state === "completed" ? <p className="text-sm">Payment received.</p> : null}
      {state === "failed" ? <p className="text-sm text-destructive">That payment did not go through. Try again, or contact support if M-Pesa took the money.</p> : null}
      {order.error ? <p className="text-sm text-destructive" role="alert">{order.error.message}</p> : null}
      <p className="text-xs text-muted-foreground">An eCard is issued after its AHA requirements are met with an AHA instructor. Fees are not refundable.</p>
    </div>
  );
}
