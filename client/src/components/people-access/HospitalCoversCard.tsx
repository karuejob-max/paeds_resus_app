import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";

/** Hospital Covers for the Nursing Division: any number can be appointed, and each has Division-wide rights across nursing. */
export function HospitalCoversCard({ institutionId }: { institutionId: number }) {
  const { toast } = useToast();
  const utils = trpc.useUtils();
  const covers = trpc.institutionAccountability.listHospitalCovers.useQuery({ institutionId }, { retry: 1 });
  const staff = trpc.institution.getStaffMembers.useQuery({ institutionId, includeRemoved: false }, { retry: 1, staleTime: 30_000 });
  const [search, setSearch] = useState("");
  const refresh = () => utils.institutionAccountability.listHospitalCovers.invalidate({ institutionId });
  const add = trpc.institutionAccountability.addHospitalCover.useMutation({
    onSuccess: () => { toast({ title: "Hospital Cover added" }); void refresh(); },
    onError: e => toast({ title: "Could not add", description: e.message, variant: "destructive" }),
  });
  const end = trpc.institutionAccountability.endHospitalCover.useMutation({ onSuccess: () => void refresh(), onError: e => toast({ title: "Could not remove", description: e.message, variant: "destructive" }) });
  const current = new Set((covers.data ?? []).map(c => c.userId));
  const matches = search.trim().length < 2 ? [] : (staff.data ?? []).filter(s => s.userId && !current.has(s.userId) && s.staffName.toLowerCase().includes(search.trim().toLowerCase())).slice(0, 6);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Hospital Covers</CardTitle>
        <CardDescription>Nurses who cover the whole hospital for the Nursing Division. Appoint as many as you need. Like the Director of Nursing and Deputy DNS, they can read and manage every nursing role and record.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {covers.data?.length ? (
          <ul className="space-y-2">
            {covers.data.map(c => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-2 text-sm">
                <span className="min-w-0 break-words"><span className="font-medium">{c.name ?? c.email}</span> <Badge variant="outline">Hospital Cover</Badge></span>
                <Button type="button" size="sm" variant="outline" disabled={end.isPending} onClick={() => end.mutate({ institutionId, coverId: c.id })}>Remove</Button>
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-muted-foreground">No Hospital Covers appointed yet.</p>}
        <div className="space-y-2">
          <input className="w-full rounded-md border bg-background px-3 py-2 text-sm" placeholder="Type a staff member's name to add" aria-label="Find staff to add as Hospital Cover" value={search} onChange={e => setSearch(e.target.value)} />
          {matches.map(s => (
            <div key={s.id} className="flex items-center justify-between gap-2 rounded-md border p-2 text-sm">
              <span className="min-w-0 break-words">{s.staffName}</span>
              <Button type="button" size="sm" disabled={add.isPending} onClick={() => { add.mutate({ institutionId, userId: s.userId as number }); setSearch(""); }}>Add as Hospital Cover</Button>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
