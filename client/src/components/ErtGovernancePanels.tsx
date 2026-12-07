import { trpc } from "@/lib/trpc";
import { fixLinks } from "@/lib/fix-links";
import { DECLINE_CATEGORIES } from "@shared/ert-role-decline";
import { ERT_ROLES } from "@shared/duty-rota-ert";

const roleLabel = Object.fromEntries(ERT_ROLES.map(r => [r.key, r.label]));

/** Who the planner treats as in-charge on each ward (head/deputy, else first on the rota), next to the head record, so mismatches get fixed. */
export function InChargeCheck({ institutionId }: { institutionId: number }) {
  const q = trpc.dutyRota.inChargeCheck.useQuery({ institutionId }, { staleTime: 60_000, retry: 1 });
  if (q.isLoading || q.error || !q.data?.departments.length) return null;
  return (
    <div className="rounded-md border p-3 text-xs">
      <p className="font-medium">Who is in-charge on each ward (goes last in each UTL cycle)</p>
      <div className="mt-2 overflow-x-auto"><table className="w-full min-w-[480px] text-left">
        <thead className="text-muted-foreground"><tr><th className="py-1 pr-2">Ward</th><th className="px-2">Listed first</th><th className="px-2">Head / deputy on record</th><th className="px-2">Treated as in-charge</th></tr></thead>
        <tbody>{q.data.departments.map(d => (
          <tr key={d.departmentId} className="border-t align-top">
            <td className="py-1 pr-2">{d.departmentName}</td>
            <td className="px-2">{d.firstListed ?? "—"}</td>
            <td className="px-2">{[d.head, d.deputy].filter(Boolean).join(" / ") || <span className="text-amber-800">No head on record</span>}{d.headLeftInstitution ? <span className="block text-amber-800">{d.head} is no longer an active member here: the in-charge has probably changed or resigned.</span> : d.headLikelyChanged ? <span className="block text-amber-800">{d.head} is not on this ward's rota: the in-charge has probably changed. {d.suggestedHead ? `${d.suggestedHead} is listed first and is being treated as in-charge.` : ""} Update the ward head: <a className="underline" href={fixLinks.wardHead(institutionId)}>open ERCo governance</a>.</span> : null}</td>
            <td className="px-2">{d.treatedAsInCharge.join(", ") || "—"}{d.head && !d.firstListedIsHeadOrDeputy && !d.headLikelyChanged && !d.headLeftInstitution ? <span className="block text-amber-800">First listed differs from head</span> : null}</td>
          </tr>))}</tbody>
      </table></div>
    </div>
  );
}

/** Where nurses decline roles and which skills are waiting to be worked on, scoped to what the viewer may see. */
export function DeclineChallenges({ institutionId }: { institutionId: number }) {
  const q = trpc.iersShiftTeam.declineChallenges.useQuery({ institutionId }, { staleTime: 60_000, retry: 1 });
  const d = q.data;
  if (q.isLoading || q.error || !d || d.totalDeclined === 0 && d.openSkillFollowups === 0) return null;
  const label = Object.fromEntries(DECLINE_CATEGORIES.map(c => [c.key, c.label]));
  return (
    <div className="rounded-md border p-3 text-xs">
      <p className="font-medium">Where roles are being declined ({d.totalDeclined})</p>
      <ul className="mt-1 space-y-0.5">{Object.entries(d.byCategory).map(([k, v]) => <li key={k}>{label[k] ?? k}: <strong>{v}</strong></li>)}</ul>
      {Object.keys(d.skillGapsByRole).length ? <p className="mt-2">Skills to work on: {Object.entries(d.skillGapsByRole).map(([k, v]) => `${roleLabel[k] ?? k} (${v})`).join(", ")}</p> : null}
      <p className="mt-1">Open skill follow-ups: <strong>{d.openSkillFollowups}</strong>{d.overdueSkillFollowups ? <span className="text-amber-800"> · {d.overdueSkillFollowups} overdue</span> : null}</p>
    </div>
  );
}

const KIND_TEXT: Record<string, string> = {
  head_not_on_rota: "Ward head, not on the rota: the in-charge may have changed or left",
  deputy_not_on_rota: "Deputy, not on the rota",
  on_list_not_on_rota: "On the ward list, not on the rota",
};

/** Ward list vs published rota: each person missing from the rota is a question to settle (moved, on leave, resigned, left off by mistake). */
export function RotaDiscrepancies({ institutionId }: { institutionId: number }) {
  const q = trpc.dutyRota.rotaDiscrepancies.useQuery({ institutionId }, { staleTime: 60_000, retry: 1 });
  if (q.isLoading || q.error || !q.data?.departments.length) return null;
  return (
    <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
      <p className="font-medium">To review: the ward list and the published rota do not match</p>
      <p className="mt-1">For each name, find out whether they moved ward, are on long leave, resigned, or were left off the rota by mistake. Then fix the ward list or re-publish the rota. Until then they are not counted in the ERT.</p>
      <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 font-medium">
        <a className="underline" href={fixLinks.wardList(institutionId)}>Fix the ward list (staff and departments)</a>
        <a className="underline" href={fixLinks.uploadRota(institutionId)}>Upload the corrected rota</a>
        <a className="underline" href={fixLinks.wardHead(institutionId)}>Change a ward head</a>
      </p>
      <div className="mt-2 space-y-2">
        {q.data.departments.map(d => (
          <div key={d.departmentId}>
            <p className="font-medium">{d.departmentName} <span className="font-normal text-amber-900">({d.rotaMonth})</span></p>
            <ul className="ml-4 list-disc">{d.items.map(i => <li key={`${i.kind}-${i.userId ?? i.staffMemberId ?? i.name}`}>{i.name}: {KIND_TEXT[i.kind]}</li>)}</ul>
          </div>
        ))}
      </div>
    </div>
  );
}
