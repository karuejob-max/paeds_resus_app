import { CODE_READY_LADDER, CODE_READY_TOTAL_KES } from "@shared/code-ready-pricing";

const STEPS = ["Join your team and start BLS", "Study ACLS online", "Practise with your team online", "Hands-on day at work, exam and ResusPass"];

/** Code Ready in four lines, for visitors and learners. */
export function CodeReadyHowItWorks({ showTotal = true }: { showTotal?: boolean }) {
  return (
    <div className="space-y-2">
      <ol className="space-y-2 text-sm">
        {CODE_READY_LADDER.map((s, i) => (
          <li key={s.stage} className="flex items-center justify-between gap-3 rounded-lg border bg-card p-3">
            <span>{s.stage}. {STEPS[i]}</span>
            <span className="whitespace-nowrap font-semibold tabular-nums">KES {s.paymentKes.toLocaleString("en-KE")}</span>
          </li>
        ))}
      </ol>
      <p className="text-sm text-muted-foreground">
        {showTotal ? `KES ${CODE_READY_TOTAL_KES.toLocaleString("en-KE")} in total. ` : ""}Pay by M-Pesa, one step at a time. Fees are not refundable.
      </p>
    </div>
  );
}
