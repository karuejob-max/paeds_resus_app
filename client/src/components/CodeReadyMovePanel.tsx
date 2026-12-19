import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { trpc } from "@/lib/trpc";
import { MOVE_FLAG_TEXT } from "@shared/code-ready-move";

const kes = (n: number) => `KES ${n.toLocaleString("en-KE")}`;

/**
 * Admin: move NERP and IERP learners into Code Ready, one at a time, from a dry run. Moving copies their payments into
 * Code Ready and leaves NERP and IERP exactly as they are. No email or message is sent.
 */
export default function CodeReadyMovePanel() {
  const utils = trpc.useUtils();
  const preview = trpc.codeReady.adminMovePreview.useQuery(undefined, { retry: false });
  const done = () => utils.codeReady.adminMovePreview.invalidate();
  const move = trpc.codeReady.adminMoveApply.useMutation({ onSuccess: done });
  const invite = trpc.codeReady.adminInviteSwitch.useMutation({ onSuccess: done });
  const bought = trpc.codeReady.adminMarkCardBought.useMutation({ onSuccess: done });
  const welcome = trpc.codeReady.adminSendWelcome.useMutation({ onSuccess: done });
  const moveAll = trpc.codeReady.adminMoveAll.useMutation({ onSuccess: done });
  const pendingUpdates = trpc.codeReady.adminTeamUpdatePending.useQuery(undefined, { retry: false });
  const sendUpdates = trpc.codeReady.adminSendTeamUpdates.useMutation({ onSuccess: () => pendingUpdates.refetch() });
  const backfill = trpc.codeReady.adminBackfillCredits.useMutation();
  const buildTeams = trpc.codeReady.adminBuildFounderTeams.useMutation();
  const finished = trpc.codeReady.adminGrandfatherPreview.useQuery(undefined, { retry: false });
  const grandfather = trpc.codeReady.adminGrandfatherApply.useMutation({ onSuccess: () => finished.refetch() });
  const notePending = trpc.codeReady.adminGrandfatherNotePending.useQuery(undefined, { retry: false });
  const sendNotes = trpc.codeReady.adminSendGrandfatherNotes.useMutation({ onSuccess: () => notePending.refetch() });
  const toCredit = (finished.data ?? []).filter((r) => r.creditKes > 0 && !r.alreadyMoved);
  const skipped = move.data?.filter((r) => !r.moved) ?? [];
  const movable = (preview.data ?? []).filter((r) => !r.blocked && !r.alreadyMoved).length;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Move NERP and IERP learners</CardTitle>
        <CardDescription>A dry run until you press Move. A learner gets the welcome note only if you press Send welcome note. Let them switch shows the learner a card to move themselves and emails nothing. Press Move again to pick up payments made since.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2 text-sm">
        <div className="space-y-1 rounded border border-primary/30 bg-primary/5 p-3">
          <Button
            disabled={moveAll.isPending || movable === 0}
            onClick={() => { if (window.confirm(`Move ${movable} NERP and IERP learners into Code Ready? Their payments are copied over, NERP and IERP stay as they are, and nothing is emailed. Anyone flagged is left for you to look at.`)) moveAll.mutate(); }}
          >
            {movable === 0 ? "Everyone who can be moved has moved" : `Move everyone who can be moved (${movable})`}
          </Button>
          {moveAll.data ? (
            <p role="status">Moved {moveAll.data.moved}. Already moved {moveAll.data.alreadyMoved}. {moveAll.data.needsLook.length ? `${moveAll.data.needsLook.length} need a look first: ${moveAll.data.needsLook.map((n) => n.name || `User ${n.userId}`).join(", ")}.` : "None need a look."}</p>
          ) : null}
        </div>
        <div className="space-y-1 rounded border p-3">
          <p className="font-medium">Team update email</p>
          <p className="text-muted-foreground">Explains to moved learners that they already have a team named after them and how their link and credit work. Sent once per learner.</p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              disabled={sendUpdates.isPending || !pendingUpdates.data?.pending}
              onClick={() => { if (window.confirm(`Email the team update to ${pendingUpdates.data?.pending} moved learners? It cannot be unsent.`)) sendUpdates.mutate(); }}
            >
              {pendingUpdates.data?.pending ? `Email the team update to ${pendingUpdates.data.pending} moved learners` : "No moved learner is waiting for the team update"}
            </Button>
            <Button variant="outline" disabled={buildTeams.isPending} onClick={() => { if (window.confirm("Make the team, with their colleagues in it, for every moved learner who already invited someone?")) buildTeams.mutate(); }}>Build teams for people who already invited colleagues</Button>
            <Button variant="outline" disabled={backfill.isPending} onClick={() => { if (window.confirm("Apply colleague credit for everyone who already qualifies?")) backfill.mutate(); }}>Apply colleague credit earned so far</Button>
          </div>
          {sendUpdates.data ? <p role="status">Sent {sendUpdates.data.sent}. {sendUpdates.data.failed.length ? `${sendUpdates.data.failed.length} did not send: ${sendUpdates.data.failed.map((f) => `user ${f.userId} (${f.reason})`).join("; ")}` : "None failed."}</p> : null}
          {buildTeams.data ? <p role="status">Made {buildTeams.data.founders} teams and placed {buildTeams.data.colleaguesPlaced} colleagues.</p> : null}
          {backfill.data ? <p role="status">Checked {backfill.data.checked} colleagues. Credited {backfill.data.granted} totalling {kes(backfill.data.totalKes)}.</p> : null}
          {[sendUpdates.error, backfill.error, buildTeams.error].filter(Boolean).map((e, i) => <p key={i} className="text-destructive" role="alert">{e!.message}</p>)}
        </div>
        <div className="space-y-1 rounded border p-3">
          <p className="font-medium">Learners who finished with us before Code Ready</p>
          <p className="text-muted-foreground">A current final certificate counts as paid: BLS is the first step (KES 1,000), ACLS is the whole KES 7,000. Nothing is guessed from payments. NERP and IERP learners are moved above, not here.</p>
          <Button
            variant="outline"
            disabled={grandfather.isPending || !toCredit.length}
            onClick={() => { if (window.confirm(`Count ${toCredit.length} learners as having paid for what they finished? Nothing is emailed.`)) grandfather.mutate(); }}
          >
            {toCredit.length ? `Count ${toCredit.length} finished learners as paid` : "No finished learner is waiting"}
          </Button>
          <Button
            variant="outline"
            disabled={sendNotes.isPending || !notePending.data?.pending}
            onClick={() => { if (window.confirm(`Email the welcome note to ${notePending.data?.pending} learners who were counted as paid? It cannot be unsent.`)) sendNotes.mutate(); }}
          >
            {notePending.data?.pending ? `Email the welcome note to ${notePending.data.pending} finished learners` : "No finished learner is waiting for the welcome note"}
          </Button>
          {sendNotes.data ? <p role="status">Sent {sendNotes.data.sent}. {sendNotes.data.failed.length ? `${sendNotes.data.failed.length} did not send: ${sendNotes.data.failed.map((f) => `user ${f.userId} (${f.reason})`).join("; ")}` : "None failed."}</p> : null}
          {sendNotes.error ? <p className="text-destructive" role="alert">{sendNotes.error.message}</p> : null}
          {grandfather.data ? <p role="status">Credited {grandfather.data.credited} learners, KES {grandfather.data.totalKes.toLocaleString("en-KE")} in total.</p> : null}
          {grandfather.error ? <p className="text-destructive" role="alert">{grandfather.error.message}</p> : null}
          <details>
            <summary className="cursor-pointer">Who ({(finished.data ?? []).length})</summary>
            <ul className="mt-1 space-y-1 text-xs">
              {(finished.data ?? []).map((r) => (
                <li key={r.userId}>{r.name}: {[r.done.bls ? "BLS" : "", r.done.acls ? "ACLS" : ""].filter(Boolean).join(" + ")} · on ledger KES {r.paidKes.toLocaleString("en-KE")} · {r.alreadyMoved ? "moved from NERP/IERP" : r.creditKes ? `add KES ${r.creditKes.toLocaleString("en-KE")}` : "nothing to add"}</li>
              ))}
            </ul>
          </details>
        </div>
        {preview.isLoading ? <p>Reading the NERP and IERP records…</p> : null}
        {preview.error ? <p className="text-destructive" role="alert">{preview.error.message}</p> : null}
        {preview.data && !preview.data.length ? <p>No NERP or IERP learners found.</p> : null}
        {(preview.data ?? []).map((r) => (
          <div key={`${r.programme}-${r.userId}`} className="space-y-1 rounded border p-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-medium">{r.name || `User ${r.userId}`} <Badge variant="outline">{r.programme.toUpperCase()}</Badge></span>
              <span className="flex gap-2">
                {r.alreadyMoved ? <Button size="sm" variant="ghost" disabled={bought.isPending} onClick={() => bought.mutate({ userId: r.userId })}>Card already bought</Button> : null}
                {r.alreadyMoved ? (
                  <Button size="sm" variant="ghost" disabled={r.welcomeSent || welcome.isPending} onClick={() => { if (window.confirm(`Email the welcome note to ${r.name || "this learner"}?`)) welcome.mutate({ userId: r.userId }); }}>
                    {r.welcomeSent ? "Welcome sent" : "Send welcome note"}
                  </Button>
                ) : null}
                {!r.alreadyMoved ? (
                  <Button size="sm" variant="ghost" disabled={r.blocked || r.invited || invite.isPending} onClick={() => invite.mutate({ userIds: [r.userId] })}>
                    {r.invited ? "Can switch" : "Let them switch"}
                  </Button>
                ) : null}
                <Button size="sm" variant="outline" disabled={r.blocked || move.isPending || (r.alreadyMoved && r.newMoneyKes === 0)} onClick={() => move.mutate({ userIds: [r.userId] })}>
                  {r.alreadyMoved ? (r.newMoneyKes > 0 ? `Carry ${kes(r.newMoneyKes)}` : "Moved") : "Move"}
                </Button>
              </span>
            </div>
            <p className="text-muted-foreground">Paid {kes(r.paidKes)}. With the card {kes(r.owedKeepingCardKes)}, without it {kes(r.owedDroppingCardKes)}.</p>
            {r.flags.map((f) => <p key={f} className={r.blocked ? "text-destructive" : "text-amber-600"}>{MOVE_FLAG_TEXT[f]}</p>)}
          </div>
        ))}
        {skipped.map((s) => <p key={s.userId} className="text-destructive" role="alert">User {s.userId} was not moved: {s.reason}</p>)}
        {[move.error, moveAll.error, invite.error, bought.error, welcome.error].filter(Boolean).map((e, i) => <p key={i} className="text-destructive" role="alert">{e!.message}</p>)}
      </CardContent>
    </Card>
  );
}
