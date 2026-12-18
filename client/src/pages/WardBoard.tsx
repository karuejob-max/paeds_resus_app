import { Link } from "wouter";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { BoardSituation, BoardMemberRow } from "@shared/ward-board";

/** The words a learner sends to a colleague. The invite code in the link is what brings them into this team. */
export function inviteMessage(teamName: string, url: string): string {
  return `Join my Code Ready team "${teamName}". We practise BLS and ACLS together and see how the whole ward is doing. ${url}`;
}

/**
 * The ward board: how the learner's Code Ready team is doing across the Life Support simulations. Team first: what the team
 * has cleared and what nobody on it has cleared yet. Teammates appear by first name only, and only to each other.
 */
export default function WardBoard() {
  const q = trpc.wardBoard.mine.useQuery(undefined, { retry: false });
  if (q.isLoading) return <div className="flex min-h-[40vh] items-center justify-center"><Loader2 className="h-6 w-6 animate-spin" aria-label="Loading" /></div>;
  const data = q.data;
  if (!data) {
    return <div className="mx-auto max-w-xl space-y-3 p-6" data-testid="ward-board-empty">
      <h1 className="text-xl font-semibold">Your ward board</h1>
      <p className="text-sm text-slate-700">The board shows how your Code Ready team is doing. You are not in a team yet. Join one from a colleague's link, or start your own and bring colleagues in.</p>
      <Button asChild className="min-h-11"><Link href="/code-ready/home">Go to my Code Ready steps</Link></Button>
    </div>;
  }
  const { board, team } = data;
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  const inviteUrl = `${origin}/code-ready?ref=${data.inviteCode}`;
  const message = inviteMessage(team.name, inviteUrl);
  const copy = async () => { try { await navigator.clipboard.writeText(inviteUrl); toast.success("Invite link copied"); } catch { toast.error("Could not copy. Select the link and copy it."); } };

  return <div className="mx-auto max-w-2xl space-y-4 p-4" data-testid="ward-board">
    <div>
      <p className="text-xs font-semibold uppercase tracking-widest text-indigo-700">Ward board</p>
      <h1 className="text-2xl font-semibold">{team.name}</h1>
      <p className="mt-1 text-sm text-slate-700" data-testid="ward-headline">{data.headline}</p>
    </div>

    <div role="progressbar" aria-valuenow={board.team.percent} aria-valuemin={0} aria-valuemax={100} aria-label="Situations the team has cleared" className="h-3 overflow-hidden rounded-full bg-slate-200">
      <div className="h-full bg-emerald-600" style={{ width: `${board.team.percent}%` }} />
    </div>

    {data.challenge && <Card className="border-indigo-300 bg-indigo-50" data-testid="ward-challenge">
      <CardHeader>
        <p className="text-xs font-semibold uppercase tracking-widest text-indigo-700">This week's ward challenge</p>
        <CardTitle className="text-lg">{data.challenge.mode === "beat_best" ? `Beat ${data.challenge.bestToBeat?.firstName}'s ${data.challenge.bestToBeat?.score}% on ${data.challenge.title}` : data.challenge.title}</CardTitle>
        <CardDescription className="text-indigo-950">{data.challenge.reason}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        <p className="text-sm" data-testid="ward-challenge-progress">{data.challenge.everyoneCleared ? "Everyone on the team has done it this week. Well done." : `${data.challenge.clearedThisWeek.length} of ${data.challenge.memberCount} on the team ${data.challenge.mode === "beat_best" ? "have beaten it" : "have cleared it"} this week${data.challenge.clearedThisWeek.length ? `: ${data.challenge.clearedThisWeek.join(", ")}` : ""}. It resets on Monday.`}</p>
        {!data.challenge.everyoneCleared && <Button asChild className="min-h-11"><Link href={data.challenge.playPath}>Play it now</Link></Button>}
      </CardContent>
    </Card>}

    {board.next && !data.challenge && <Card className="border-primary" data-testid="ward-next">
      <CardHeader><CardTitle className="text-lg">Next for the team: {board.next.title}</CardTitle><CardDescription>{board.next.reason}</CardDescription></CardHeader>
      <CardContent><Button asChild className="min-h-11"><Link href={board.next.playPath}>Play it now</Link></Button></CardContent>
    </Card>}

    {board.tracks.map((track, i) => (
      <details key={track.trackId} open={i === 0 || track.situations.some((s) => s.needsHand && track.cleared === 0)} className="rounded-lg border bg-card p-3" data-testid={`ward-track-${track.trackId}`}>
        <summary className="min-h-11 cursor-pointer text-sm font-semibold">{track.label}: {track.cleared} of {track.total} cleared by the team</summary>
        <ul className="mt-2 divide-y">
          {[...track.situations].sort((a, b) => Number(b.needsHand) - Number(a.needsHand)).map((s) => <SituationRow key={s.id} s={s} names={new Map(board.members.map((m) => [m.userId, m]))} />)}
        </ul>
      </details>
    ))}

    <Card>
      <CardHeader><CardTitle className="text-base">Your team</CardTitle><CardDescription>{team.fillLine}</CardDescription></CardHeader>
      <CardContent>
        <ul className="divide-y text-sm" data-testid="ward-members">
          {board.members.map((m) => <MemberRow key={m.userId} m={m} />)}
        </ul>
      </CardContent>
    </Card>

    {team.seatsLeft > 0 && <Card data-testid="ward-invite">
      <CardHeader><CardTitle className="text-base">Bring a colleague in</CardTitle>
        <CardDescription>{team.seatsLeft} {team.seatsLeft === 1 ? "seat is" : "seats are"} left. Anyone who joins from your link goes into your team, unless they already have one.</CardDescription></CardHeader>
      <CardContent className="flex flex-wrap gap-2">
        <Button className="min-h-11" onClick={() => window.open(`https://wa.me/?text=${encodeURIComponent(message)}`, "_blank", "noopener")}>Invite on WhatsApp</Button>
        <Button className="min-h-11" variant="outline" onClick={() => void copy()}>Copy invite link</Button>
      </CardContent>
    </Card>}
    <p className="text-xs text-slate-500">Synthetic training simulations. The board shows practice, not competence, and it does not issue a credential. Teammates see first names only.</p>
  </div>;
}

function SituationRow({ s, names }: { s: BoardSituation; names: Map<number, BoardMemberRow> }) {
  return <li className="space-y-1 py-2" data-testid={`ward-situation-${s.id}`}>
    <div className="flex flex-wrap items-start justify-between gap-2">
      <span className="text-sm font-medium">{s.title}</span>
      {s.needsHand ? <span className="rounded bg-amber-100 px-1.5 py-0.5 text-xs font-semibold text-amber-900">Needs a hand</span> : <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-xs font-semibold text-emerald-900">Cleared by {s.clearedBy}</span>}
    </div>
    <div className="flex flex-wrap gap-1 text-xs">
      {s.cells.map((c) => <span key={c.userId} className={`rounded border px-1.5 py-0.5 ${c.cleared ? "border-emerald-300 bg-emerald-50 text-emerald-900" : c.bestScore !== null ? "border-amber-300 bg-amber-50 text-amber-900" : "text-slate-500"}`}>
        {names.get(c.userId)?.firstName ?? "Teammate"}: {c.bestScore === null ? "not played" : `${c.bestScore}%${c.cleared ? " cleared" : ""}`}
      </span>)}
    </div>
    {s.needsHand && <Link href={s.playPath} className="inline-flex min-h-11 items-center text-sm font-medium text-indigo-700 underline">Play this one</Link>}
  </li>;
}

function MemberRow({ m }: { m: BoardMemberRow }) {
  return <li className="flex flex-wrap items-center justify-between gap-2 py-2">
    <span className="font-medium">{m.firstName}{m.isYou ? " (you)" : ""}</span>
    <span className="text-xs text-slate-600">{m.cleared} of {m.total} cleared · {m.runsThisWeek} {m.runsThisWeek === 1 ? "run" : "runs"} this week</span>
  </li>;
}
