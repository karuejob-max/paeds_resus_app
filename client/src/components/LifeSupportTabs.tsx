import { Link, useLocation } from "wouter";
import { trpc } from "@/lib/trpc";

const TABS = [
  { href: "/admin/life-support-progress", label: "Progress & Phase 3 days" },
  { href: "/admin/aha-proof-review", label: "eLearning & IERP evidence", key: "elearningProof" as const },
  { href: "/admin/nerp-verification", label: "NERP verification" },
  { href: "/admin/ierp-campaigns", label: "IERP campaigns" },
  { href: "/admin/final-exam", label: "Final exam results", key: "finalExam" as const },
  { href: "/admin/completion-records", label: "Completion ledger" },
  { href: "/admin/acls-review", label: "ACLS review" },
  { href: "/admin/acls-progress", label: "ACLS progress" },
];

/** One strip across the Life Support admin pages so they read as a single area. */
export function LifeSupportTabs() {
  const [location] = useLocation();
  const pending = trpc.adminStats.getPendingCounts.useQuery(undefined, { retry: false, staleTime: 60_000 });
  return (
    <nav aria-label="Life Support admin" className="mb-4 flex flex-wrap gap-2 border-b pb-3">
      {TABS.map(tab => {
        const active = location === tab.href;
        const n = !pending.data ? 0 : tab.key === "elearningProof" ? pending.data.elearningProof + pending.data.ierpEvidence : tab.key === "finalExam" ? pending.data.finalExam : 0;
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={active ? "page" : undefined}
            className={`rounded-full px-3 py-1.5 text-sm ${active ? "bg-primary text-primary-foreground" : "bg-muted hover:bg-muted/70"}`}
          >
            {tab.label}
            {n > 0 ? <span className="ml-2 rounded-full bg-amber-500 px-1.5 text-xs text-white">{n}</span> : null}
          </Link>
        );
      })}
    </nav>
  );
}
