import { Clock } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { describeTrialStatus } from "@shared/ilsp-trial";

const TONE = {
  info: "border-sky-200 bg-sky-50 text-sky-900 dark:border-sky-900 dark:bg-sky-950/30 dark:text-sky-100",
  warning: "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-100",
  critical: "border-red-300 bg-red-50 text-red-900 dark:border-red-800 dark:bg-red-950/30 dark:text-red-100",
} as const;

/** Shows trial days left for IERS and ICPD, with the post-trial billing basis. Renders nothing otherwise. */
export function InstitutionTrialBanner({ institutionId, onOpenAdministration }: { institutionId: number; onOpenAdministration?: () => void }) {
  const { data } = trpc.institutionProducts.getCatalog.useQuery({ institutionId }, { retry: false });
  const items = (data ?? [])
    .filter(p => p.productKey === "iers" || p.productKey === "cpd_portal")
    .map(p => ({ name: p.productKey === "iers" ? "IERS" : "ICPD", info: describeTrialStatus({ status: p.subscriptionStatus, expiresAt: p.expiresAt, graceEndsAt: p.graceEndsAt }) }))
    .filter((x): x is { name: string; info: NonNullable<ReturnType<typeof describeTrialStatus>> } => x.info !== null);
  if (!items.length) return null;
  const worst = items.some(i => i.info.tone === "critical") ? "critical" : items.some(i => i.info.tone === "warning") ? "warning" : "info";
  return (
    <section className={`rounded-lg border p-4 text-sm ${TONE[worst]}`} aria-label="Trial status">
      <p className="flex items-center gap-2 font-semibold">
        <Clock className="h-4 w-4" aria-hidden /> Included with your Institutional Life Support Program
      </p>
      <ul className="mt-2 space-y-1">
        {items.map(i => (
          <li key={i.name}>
            <span className="font-medium">{i.name}:</span> {i.info.headline}
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs opacity-90">
        To continue afterwards, IERS is billed per year by facility level and ICPD per year by your total staff count (clinical and non-clinical).
        {onOpenAdministration ? (
          <>
            {" "}
            <button type="button" className="underline" onClick={onOpenAdministration}>
              See product access and renewal
            </button>
          </>
        ) : null}
      </p>
    </section>
  );
}
