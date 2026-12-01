import { useEffect, useMemo, useState } from "react";
import { trpc } from "@/lib/trpc";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { CadreBadge } from "@/components/CadreBadge";

const statusTone = (status: string) => status === "current" ? "bg-emerald-100 text-emerald-900" : status === "expiring" ? "bg-amber-100 text-amber-900" : "bg-rose-100 text-rose-900";
const statusWord = (status: string) => status === "current" ? "Current" : status === "expiring" ? "Expiring soon" : status === "expired" ? "Expired" : "Missing";

function Tile({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return <div className="rounded-lg border bg-background p-3"><p className="text-xs text-muted-foreground">{label}</p><p className="text-xl font-semibold">{value}</p>{hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}</div>;
}

/**
 * A User 360 for a department: who is in it, their cadre, licence and Life Support standing, years of experience and CPD, in one place.
 * Anyone with access to the accountability data sees the departments they are allowed to (administrators, division heads, department heads).
 */
export function InstitutionDepartmentFile({ institutionId }: { institutionId: number }) {
  const query = trpc.institutionAccountability.getComplianceDashboard.useQuery({ institutionId, periodType: "quarterly" }, { retry: 1, staleTime: 30_000 });
  const data = query.data;
  const [departmentId, setDepartmentId] = useState<number | null>(null);
  const [search, setSearch] = useState("");
  useEffect(() => { if (departmentId == null && data?.departments.length) setDepartmentId(data.departments[0].departmentId); }, [data, departmentId]);
  const department = data?.departments.find(d => d.departmentId === departmentId) ?? null;
  const people = useMemo(() => (data?.people ?? []).filter(p => department && p.department === department.department).filter(p => !search.trim() || p.fullName.toLowerCase().includes(search.trim().toLowerCase())), [data, department, search]);
  const head = data?.heads.find(h => h.departmentId === departmentId);

  if (query.isLoading) return <p className="text-sm text-muted-foreground">Loading department files…</p>;
  if (query.isError) return <p role="alert" className="text-sm text-destructive">Department files are not available to you: {query.error.message}</p>;
  if (!data || data.departments.length === 0) return <p className="text-sm text-muted-foreground">No departments to show yet.</p>;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Department file</CardTitle>
        <CardDescription>Members, cadre, licences, Life Support, years of experience and CPD for one department. Open a person for their full file.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Departments">
          {data.departments.map(d => (
            <Button key={d.departmentId} type="button" size="sm" variant={d.departmentId === departmentId ? "default" : "outline"} onClick={() => setDepartmentId(d.departmentId)}>{d.department} ({d.staffCount})</Button>
          ))}
        </div>
        {department ? (
          <>
            <p className="text-sm text-muted-foreground">Head: <span className="font-medium text-foreground">{head?.fullName ?? "Not appointed"}</span></p>
            <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
              <Tile label="Members" value={department.staffCount} />
              <Tile label="Licence current" value={`${department.licensedCurrentOrExpiring}/${department.staffCount}`} />
              <Tile label="Life Support current" value={`${department.lifeSupportCurrentOrExpiring}/${department.staffCount}`} />
              <Tile label="Avg years of experience" value={department.averageYearsOfExperience ?? "n/a"} hint={department.experienceRecordedStaff ? `from ${department.experienceRecordedStaff} people` : "none recorded"} />
              <Tile label="CPD attendance" value={`${Math.round(department.attendanceRate)}%`} />
              <Tile label="CPD points" value={department.cpdPointsAwarded} />
              <Tile label="Sessions presented" value={department.sessionsPresented + department.sessionsCoPresented} />
              <Tile label="ERT duty ready" value={`${department.ertClinicalDutyReady}/${department.staffCount}`} />
            </div>
            {data.peopleRestricted ? <p className="text-sm text-muted-foreground">Individual details are not available to your role.</p> : (
              <>
                <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Find a member" aria-label="Find a member of this department" />
                {people.length === 0 ? <p className="text-sm text-muted-foreground">No members match.</p> : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[760px] text-left text-sm">
                      <thead><tr className="border-b text-xs text-muted-foreground"><th className="px-2 py-2">Member</th><th className="px-2 py-2">Cadre</th><th className="px-2 py-2">Years</th><th className="px-2 py-2">Licence</th><th className="px-2 py-2">Life Support</th><th className="px-2 py-2">CPD</th><th className="px-2 py-2" /></tr></thead>
                      <tbody>
                        {people.map(p => (
                          <tr key={p.staffId} className="border-b last:border-0 align-top">
                            <td className="px-2 py-2 font-medium">{p.fullName}{!p.userId ? <Badge variant="outline" className="ml-2">No account</Badge> : null}</td>
                            <td className="px-2 py-2"><CadreBadge cadre={p.cadre} /></td>
                            <td className="px-2 py-2">{p.experienceRecorded ? p.yearsOfExperience : "Not recorded"}</td>
                            <td className="px-2 py-2"><span className={`rounded px-1.5 py-0.5 text-xs ${statusTone(p.licenseStatus)}`}>{statusWord(p.licenseStatus)}</span>{p.licenseExpiresAt ? <span className="block text-xs text-muted-foreground">until {new Date(p.licenseExpiresAt).toLocaleDateString()}</span> : null}</td>
                            <td className="px-2 py-2"><span className={`rounded px-1.5 py-0.5 text-xs ${statusTone(p.lifeSupportStatus)}`}>{statusWord(p.lifeSupportStatus)}</span>{p.lifeSupportSources.length ? <span className="block text-xs text-muted-foreground">{p.lifeSupportSources.join(", ")}</span> : null}</td>
                            <td className="px-2 py-2 text-xs">{p.cpdAttendedSessions}/{p.cpdEligibleSessions} sessions<span className="block text-muted-foreground">{p.cpdPointsEarned} points</span></td>
                            <td className="px-2 py-2 text-right">{p.userId ? <Button type="button" size="sm" variant="outline" onClick={() => window.location.assign(`/institution/staff?institutionId=${institutionId}&staffId=${p.userId}`)}>Open file</Button> : null}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            )}
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}
