import { formatDistanceToNow } from "date-fns";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

/** Notices raised for a department's leads: a declined UTL duty, a rota that differs from the ward list, a role answered. */
export const DEPARTMENT_ALERT_TYPES = ["iers_shift_team", "rota_discrepancy", "institution_role_response"] as const;

function isHomeLink(actionUrl: string | null | undefined): boolean {
  if (!actionUrl) return true;
  try {
    const url = new URL(actionUrl, "https://app.local");
    return url.pathname === "/institution" && url.searchParams.get("workspace") === "head" && !url.searchParams.get("section");
  } catch {
    return true;
  }
}

/**
 * "Needs you" for a Departmental Head, Deputy or ERCo at this hospital. Shows unread department notices only, so it
 * empties as they are dealt with, and says so plainly when nothing is waiting.
 */
export function DepartmentAlertsCard({ institutionId }: { institutionId: number }) {
  const utils = trpc.useUtils();
  const alerts = trpc.notifications.getNotifications.useQuery(
    { limit: 20, unreadOnly: true, institutionId, types: [...DEPARTMENT_ALERT_TYPES] },
    { staleTime: 30_000, refetchInterval: 120_000 },
  );
  const markRead = trpc.notifications.markAsRead.useMutation({
    onSuccess: () => {
      void utils.notifications.getNotifications.invalidate();
      void utils.notifications.getSummary.invalidate();
    },
  });
  const items = alerts.data?.notifications ?? [];

  if (alerts.isLoading) return null;
  if (alerts.isError) {
    return (
      <Card data-department-alerts>
        <CardHeader className="pb-2"><CardTitle className="text-base">Needs you in your department</CardTitle><CardDescription>We couldn't load your department alerts just now. They are also in the bell at the top of the page.</CardDescription></CardHeader>
      </Card>
    );
  }
  return (
    <Card data-department-alerts>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base">
          {items.length ? <AlertTriangle className="h-4 w-4 text-amber-600" /> : <CheckCircle2 className="h-4 w-4 text-emerald-600" />}
          Needs you in your department
        </CardTitle>
        <CardDescription>
          {items.length
            ? "Declined UTL duties, rota problems and answers to roles you appointed, newest first. Mark each one done once it is handled."
            : "Nothing is waiting on you right now. A declined UTL duty or a rota problem in your department will show here."}
        </CardDescription>
      </CardHeader>
      {items.length ? (
        <CardContent className="space-y-3">
          {items.map((item) => (
            <div key={item.id} className="rounded-md border p-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <p className="text-sm font-medium">{item.title}</p>
                <span className="text-xs text-muted-foreground">{formatDistanceToNow(new Date(item.createdAt), { addSuffix: true })}</span>
              </div>
              <p className="mt-1 text-sm text-muted-foreground">{item.body}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {!isHomeLink(item.actionUrl) ? <Button asChild size="sm" variant="outline"><a href={item.actionUrl ?? "#"}>Open</a></Button> : null}
                <Button type="button" size="sm" variant="secondary" disabled={markRead.isPending} onClick={() => markRead.mutate({ notificationId: String(item.id) })}>Mark done</Button>
              </div>
            </div>
          ))}
        </CardContent>
      ) : null}
    </Card>
  );
}
