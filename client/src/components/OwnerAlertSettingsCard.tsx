import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

/** Administrator-only: choose which business alerts reach you, in the app and by email. */
export function OwnerAlertSettingsCard() {
  const utils = trpc.useUtils();
  const query = trpc.ownerAlerts.getSettings.useQuery(undefined, { staleTime: 30_000 });
  const mute = trpc.ownerAlerts.setMuted.useMutation({
    onSuccess: async () => { await utils.ownerAlerts.getSettings.invalidate(); },
    onError: (error) => toast.error(error.message || "Could not save"),
  });
  const digest = trpc.ownerAlerts.sendDigestNow.useMutation({
    onSuccess: (r) => toast.success(r.sent > 0 ? "Summary sent. Check your inbox and the bell." : "Nothing was sent (all channels muted)."),
    onError: (error) => toast.error(error.message || "Could not send the summary"),
  });
  if (!query.data) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Owner alerts</CardTitle>
        <CardDescription>Know when someone enrols or pays, and what is waiting for you. Switch each one on or off, in the app and by email.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {query.data.map((e) => (
          <div key={e.key} className="flex flex-col gap-3 rounded-lg border bg-background p-3 sm:flex-row sm:items-center sm:justify-between">
            <span className="text-sm"><strong>{e.label}</strong><span className="mt-1 block text-xs text-muted-foreground">{e.description}</span></span>
            <div className="flex items-center gap-4 text-xs">
              {!("emailOnly" in e && e.emailOnly) && (
                <label className="flex items-center gap-2">In the app<Switch checked={!e.inAppMuted} disabled={mute.isPending} onCheckedChange={(on) => mute.mutate({ eventKey: e.key, channel: "inApp", muted: !on })} aria-label={`${e.label}: in the app`} /></label>
              )}
              <label className="flex items-center gap-2">Email<Switch checked={!e.emailMuted} disabled={mute.isPending} onCheckedChange={(on) => mute.mutate({ eventKey: e.key, channel: "email", muted: !on })} aria-label={`${e.label}: email`} /></label>
            </div>
          </div>
        ))}
        <Button size="sm" variant="outline" disabled={digest.isPending} onClick={() => digest.mutate()}>{digest.isPending ? "Sending…" : "Send me today's summary now"}</Button>
      </CardContent>
    </Card>
  );
}
