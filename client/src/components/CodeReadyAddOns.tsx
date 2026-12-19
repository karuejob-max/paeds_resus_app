import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { trpc } from "@/lib/trpc";
import { CodeReadyCardBuy } from "@/components/CodeReadyCardBuy";

/** The AHA eCard add-ons: a fixed dollar price, with today's shillings next to it. Shown to visitors and learners. */
export function CodeReadyAddOns({ canBuy = false }: { canBuy?: boolean } = {}) {
  const q = trpc.codeReady.cardPrices.useQuery(undefined, { retry: false });
  if (!q.data) return null;
  const { cards, kesPerUsd, setAt } = q.data;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Code Ready, with or without AHA eCards</CardTitle>
        <CardDescription>
          Code Ready is KES 7,000 in total and gives you Paeds Resus certificates. An AHA eCard is an optional extra: add it now or later.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-2 text-sm">
        {cards.map((c) => (
          <div key={c.card} className="flex flex-wrap items-center justify-between gap-2 rounded border p-2">
            <span>{c.label.replace(" card", " eCard")}</span>
            <span className="font-semibold tabular-nums">
              USD {c.usd} <span className="font-normal text-muted-foreground">about KES {c.kes.toLocaleString("en-KE")}</span>
            </span>
          </div>
        ))}
        <p className="text-xs text-muted-foreground">
          The price is set in US dollars and paid in shillings. Shown at KES {kesPerUsd} to the dollar
          {setAt ? `, set ${new Date(setAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}` : ""}.
          {canBuy ? "" : "Sign in to Code Ready to add one."}
        </p>
        {canBuy ? <CodeReadyCardBuy cards={cards} /> : null}
      </CardContent>
    </Card>
  );
}
