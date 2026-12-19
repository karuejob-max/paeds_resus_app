import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { trpc } from "@/lib/trpc";

/** Paid AHA eCards: issue each on the AHA side, then mark it here. */
export function CodeReadyCardOrdersAdmin() {
  const utils = trpc.useUtils();
  const q = trpc.codeReady.adminCardOrders.useQuery(undefined, { retry: false });
  const mark = trpc.codeReady.adminMarkCardIssued.useMutation({ onSuccess: () => utils.codeReady.adminCardOrders.invalidate() });
  return (
    <Card>
      <CardHeader><CardTitle className="text-base">eCards paid for</CardTitle></CardHeader>
      <CardContent className="space-y-2 text-sm">
        {!q.data?.length ? <p className="text-muted-foreground">None yet.</p> : q.data.map((o: any) => (
          <div key={o.id} className="flex flex-wrap items-center justify-between gap-2 rounded border p-2">
            <span>{o.name} ({o.email}): AHA {String(o.card).toUpperCase()}, KES {o.amountKes.toLocaleString("en-KE")}, {o.receipt ?? "no receipt number"}</span>
            {o.issuedAt ? <span className="text-muted-foreground">Issued</span> : <Button size="sm" variant="outline" disabled={mark.isPending} onClick={() => mark.mutate({ orderId: o.id })}>Mark issued</Button>}
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
