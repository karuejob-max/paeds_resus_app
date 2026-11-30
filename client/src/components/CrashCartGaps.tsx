import { useState } from "react";
import { AlertTriangle, CheckCircle2, PackageCheck } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

/** Crash-cart items a ward could not restock for a dated shift: critical first, with who is bringing it and who confirmed it arrived. */
export default function CrashCartGaps({ teamId }: { teamId: number }) {
  const utils = trpc.useUtils();
  const query = trpc.iersReadiness.gapsForTeam.useQuery({ teamId }, { staleTime: 20_000, retry: 1 });
  const [busy, setBusy] = useState<number | null>(null);
  const refresh = () => utils.iersReadiness.gapsForTeam.invalidate({ teamId });
  const bringing = trpc.iersReadiness.confirmBringing.useMutation({ onSuccess: () => { toast.success("Thank you. The ward has been told it is on its way."); refresh(); }, onError: e => toast.error(e.message), onSettled: () => setBusy(null) });
  const received = trpc.iersReadiness.confirmReceived.useMutation({ onSuccess: () => { toast.success("Receipt confirmed."); refresh(); }, onError: e => toast.error(e.message), onSettled: () => setBusy(null) });

  const gaps = query.data?.gaps ?? [];
  if (query.isLoading || query.error || gaps.length === 0) return null;
  const open = gaps.filter(g => g.state !== "received");
  return (
    <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50/60 p-3">
      <p className="flex items-center gap-1.5 text-sm font-semibold text-amber-900"><AlertTriangle className="h-4 w-4" aria-hidden />
        Crash-cart items the wards could not restock{open.length ? ` (${open.length} open${query.data!.openCritical ? `, ${query.data!.openCritical} critical` : ""})` : " (all received)"}
      </p>
      <p className="text-xs text-amber-900/80">If you can bring an item, say so. The ward then confirms it arrived, so it is not recorded as missing equipment.</p>
      <ul className="space-y-2">
        {gaps.map(g => (
          <li key={g.checkItemId} className="rounded-md border bg-white p-2 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="min-w-0 flex-1 break-words font-medium">{g.label}</span>
              {g.isCritical ? <Badge variant="destructive">Critical</Badge> : null}
              <Badge variant="outline">{g.departmentName ?? "Ward"}</Badge>
            </div>
            <p className="mt-0.5 text-xs text-muted-foreground">{g.itemStatus.replace(/_/g, " ")}{g.note ? ` · ${g.note}` : ""}</p>
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              {g.state === "open" && <Button size="sm" variant="outline" disabled={busy === g.checkItemId} onClick={() => { setBusy(g.checkItemId); bringing.mutate({ teamId, checkItemId: g.checkItemId }); }}><PackageCheck className="mr-1 h-4 w-4" />I am bringing it</Button>}
              {g.state === "bringing" && <>
                <span className="text-xs text-teal-800">{g.mine ? "You are" : `${g.bringingBy ?? "A colleague"} is`} bringing this.</span>
                {!g.mine && <Button size="sm" disabled={busy === g.checkItemId} onClick={() => { setBusy(g.checkItemId); received.mutate({ checkItemId: g.checkItemId }); }}><CheckCircle2 className="mr-1 h-4 w-4" />It arrived (ward staff)</Button>}
              </>}
              {g.state === "received" && <span className="flex items-center gap-1 text-xs text-green-800"><CheckCircle2 className="h-3.5 w-3.5" />Received{g.receivedBy ? ` and confirmed by ${g.receivedBy}` : ""}</span>}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
