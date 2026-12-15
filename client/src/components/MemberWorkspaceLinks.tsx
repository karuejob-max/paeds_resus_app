import { Link } from "wouter";
import { ArrowRight, Building2 } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { memberWorkspacePath } from "@shared/member-workspace-link";

/**
 * From the individual portal, one link per hospital the person belongs to. Each hospital's workspace shows only
 * that hospital: today's shift, who is on with you, the emergency team and roles to answer.
 */
export function MemberWorkspaceLinks() {
  const { data } = trpc.institutionAccountability.getMyWorkspace.useQuery(undefined, { staleTime: 30_000 });
  const institutions = data?.institutions ?? [];
  if (institutions.length === 0) return null;
  return (
    <div className="rounded-lg border border-teal-200 bg-teal-50/60 p-3">
      <p className="text-sm font-semibold text-teal-950">{institutions.length > 1 ? "Your hospitals" : "Your hospital"}</p>
      <p className="mt-0.5 text-xs text-teal-900/75">Today's shift, who is on with you, the emergency team and roles to answer, for one hospital at a time.</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {institutions.map(institution => (
          <Link key={institution.id} href={memberWorkspacePath(institution.id)} className="inline-flex items-center gap-1.5 rounded-md border border-teal-300 bg-white px-3 py-1.5 text-sm font-medium text-teal-900 hover:bg-teal-100">
            <Building2 className="h-4 w-4" />{institution.companyName}<ArrowRight className="h-3.5 w-3.5" />
          </Link>
        ))}
      </div>
    </div>
  );
}
