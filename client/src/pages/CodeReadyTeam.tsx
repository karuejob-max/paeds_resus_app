import { useEffect, useState } from "react";
import { useParams } from "wouter";
import { Loader2, MessageCircle, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "../../../server/routers";
import { trpc } from "@/lib/trpc";
import { CodeReadyAddOns } from "@/components/CodeReadyAddOns";
import { CodeReadySwitchCard } from "@/components/CodeReadySwitchCard";
import { CodeReadyHandsOnCard, CodeReadyStepsCard } from "@/components/CodeReadyHandsOn";
import { teamShareLink, teamShareMessage, whatsappShareUrl } from "@shared/code-ready-teams";
import { CODE_READY_TOTAL_KES, nextStep } from "@shared/code-ready-pricing";
import { teamNameOptions } from "@shared/code-ready-team-form";
import { KENYA_COUNTIES } from "@shared/kenya-counties";
import { TEAM_ROOM_ROLES } from "@shared/acls-team-room";

type CodeReadyMe = inferRouterOutputs<AppRouter>["codeReady"]["me"];
const kes = (n: number) => `KES ${n.toLocaleString("en-KE")}`;
const selectClass = "h-10 w-full rounded-md border bg-background px-2 text-sm";

/**
 * Code Ready team page (stage 2). Reached by the team link (/code-ready/join/CODE) or directly (/code-ready/team).
 * Not linked from the public site yet: the page only works when the Code Ready teams switch is on or for admins.
 * It says only the next step and its price. Payment is recorded elsewhere until checkout is wired (a later PR).
 */
export default function CodeReadyTeam() {
  const params = useParams<{ code?: string }>();
  const linkCode = params?.code?.trim().toUpperCase() ?? "";
  const utils = trpc.useUtils();
  const me = trpc.codeReady.me.useQuery(undefined, { retry: false });
  const preview = trpc.codeReady.preview.useQuery({ code: linkCode }, { enabled: linkCode.length === 8, retry: false });
  const offer = trpc.codeReady.switchOffer.useQuery(undefined, { retry: false });
  const refresh = () => utils.codeReady.me.invalidate();

  if (me.isLoading) return <Centered><Loader2 className="h-6 w-6 animate-spin" aria-label="Loading" /></Centered>;
  if (me.error) return <Centered><p className="text-muted-foreground">Code Ready teams are not open yet.</p></Centered>;
  const data = me.data!;

  return (
    <div className="mx-auto max-w-2xl space-y-4 p-4">
      <h1 className="text-2xl font-semibold">Your Code Ready team</h1>
      {linkCode && !data.team ? <JoinCard code={linkCode} preview={preview.data} error={preview.error?.message} paidKes={data.paidKes} onDone={refresh} /> : null}
      <CodeReadySwitchCard />
      {data.legacy ? <LegacyCard legacy={data.legacy} onChange={refresh} /> : null}
      {!data.legacy && data.features.includes("bls_coursework") ? (
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline"><a href="/micro-course/bls?programType=bls">Open BLS</a></Button>
          {data.features.includes("acls_coursework") ? <Button asChild variant="outline"><a href="/micro-course/acls?programType=acls">Open ACLS</a></Button> : null}
        </div>
      ) : null}
      <CodeReadyStepsCard />
      {data.team ? <CodeReadyHandsOnCard /> : null}
      <p className="text-sm"><a className="underline" href="/resuspass">My ResusPass and gate passes</a></p>
      {data.legacy ? (
        data.legacy.pay ? <PayCard key={`${data.paidKes}-${data.legacy.keepsAclsCard}`} nextStepText={data.legacy.pay.wording} paidKes={data.paidKes} range={data.legacy.pay} onPaid={refresh} /> : null
      ) : data.nextStep && !offer.data ? <PayCard key={data.paidKes} nextStepText={data.nextStep} paidKes={data.paidKes} onPaid={refresh} /> : null}
      {data.team ? <TeamCard data={data} onChange={refresh} /> : !linkCode ? <NoTeam paidKes={data.paidKes} nextStepText={data.legacy ? "" : offer.data ? "Switch above to start or join a team." : "Pay your first step above to start or join a team."} onDone={refresh} /> : null}
      <CodeReadyAddOns />
    </div>
  );
}

type PayRange = { minKes: number; suggestedKes: number; balanceKes: number };

/** `range` is for a learner who switched from NERP or IERP: any amount towards their own total. */
function PayCard({ nextStepText, paidKes, range, onPaid }: { nextStepText: string; paidKes: number; range?: PayRange; onPaid: () => void }) {
  const [phone, setPhone] = useState("");
  const [paymentId, setPaymentId] = useState<number | null>(null);
  const pay = trpc.codeReady.pay.useMutation({ onSuccess: (r) => setPaymentId(r.paymentId) });
  const status = trpc.codeReady.paymentStatus.useQuery(
    { paymentId: paymentId ?? 0 },
    { enabled: paymentId !== null, refetchInterval: (q) => (q.state.data && q.state.data.status !== "pending" ? false : 4000) },
  );
  const balance = range?.balanceKes ?? CODE_READY_TOTAL_KES - paidKes;
  const stepKes = range?.suggestedKes ?? nextStep(paidKes)?.amountKes ?? balance;
  const minKes = range?.minKes ?? stepKes;
  const [amount, setAmount] = useState(String(stepKes));
  const amountKes = Number(amount);
  const amountOk = Number.isInteger(amountKes) && amountKes >= minKes && amountKes <= balance;
  const state = paymentId === null ? null : status.data?.status ?? "pending";
  useEffect(() => {
    if (state === "completed") onPaid();
  }, [state]); // eslint-disable-line react-hooks/exhaustive-deps
  const send = () => { setPaymentId(null); pay.mutate({ phoneNumber: phone, amountKes }); };
  const busy = pay.isPending || state === "pending";
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{nextStepText}</CardTitle>
        <CardDescription>{paidKes > 0 ? `You have paid ${kes(paidKes)}.` : "Pay by M-Pesa. Fees are not refundable."}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        <Label htmlFor="mpesa-phone">M-Pesa number</Label>
        <Input id="mpesa-phone" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0712 345 678" />
        <Label htmlFor="mpesa-amount">Amount (KES)</Label>
        <Input id="mpesa-amount" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ""))} />
        <p className="text-xs text-muted-foreground">{range ? `Pay any amount from ${kes(minKes)} to ${kes(balance)}.` : stepKes >= balance ? `${kes(balance)} is left to pay.` : paidKes > 0 ? `Pay ${kes(stepKes)} for this step, or more, up to ${kes(balance)}.` : `Pay ${kes(stepKes)} for this step, or more if you wish.`}</p>
        <div className="flex flex-wrap gap-2">
          <Button onClick={send} disabled={phone.trim().length < 9 || !amountOk || busy}>{amountKes === stepKes ? "Pay this step" : amountOk ? `Pay ${kes(amountKes)}` : "Pay"}</Button>
          {stepKes < balance && amountKes !== balance ? <Button variant="ghost" onClick={() => setAmount(String(balance))}>Pay everything{paidKes > 0 ? ` (${kes(balance)})` : ""}</Button> : null}
        </div>
        {state === "pending" ? <p className="text-sm">Check your phone and enter your M-Pesa PIN.</p> : null}
        {state === "completed" ? <p className="text-sm">Payment received.</p> : null}
        {state === "failed" ? <p className="text-sm text-destructive">That payment did not go through. Try again, or contact support if M-Pesa took the money.</p> : null}
        {pay.error ? <p className="text-sm text-destructive" role="alert">{pay.error.message}</p> : null}
        <p className="text-xs text-muted-foreground">By paying you accept the <a className="underline" href="/terms">Terms of Use</a>.</p>
      </CardContent>
    </Card>
  );
}

function LegacyCard({ legacy, onChange }: { legacy: NonNullable<CodeReadyMe["legacy"]>; onChange: () => void }) {
  const choose = trpc.codeReady.setCardChoice.useMutation({ onSuccess: onChange });
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Welcome to Code Ready</CardTitle>
        <CardDescription>What you paid counts, and nothing you had open has closed.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2 text-sm">
        <p>You have paid {kes(legacy.paidKes)}. {legacy.balanceKes > 0 ? `${kes(legacy.balanceKes)} to go.` : "Nothing more to pay."}</p>
        {legacy.creditKes > 0 ? <p>{kes(legacy.creditKes)} stays as credit towards PALS, NRP or your yearly Code Ready check.</p> : null}
        {legacy.cardBought ? <p>Your AHA ACLS card is already bought.</p> : (
          <div className="flex flex-wrap items-center gap-2">
            <span>{legacy.keepsAclsCard ? "Your AHA ACLS card is included." : "You have dropped the AHA ACLS card."}</span>
            <Button size="sm" variant="outline" disabled={choose.isPending} onClick={() => choose.mutate({ keep: !legacy.keepsAclsCard })}>
              {legacy.keepsAclsCard ? "Drop the card and pay KES 7,000 in total" : "Keep the card"}
            </Button>
          </div>
        )}
        {choose.error ? <p className="text-destructive" role="alert">{choose.error.message}</p> : null}
      </CardContent>
    </Card>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return <div className="flex min-h-[40vh] items-center justify-center p-6">{children}</div>;
}

function JoinCard(props: { code: string; preview?: { name: string; wardName: string | null; facilityName: string | null; memberCount: number; organiserFirstName: string; status: string }; error?: string; paidKes: number; onDone: () => void }) {
  const join = trpc.codeReady.join.useMutation({ onSuccess: props.onDone });
  if (props.error) return <Card><CardContent className="p-4 text-sm text-destructive">{props.error}</CardContent></Card>;
  const p = props.preview;
  if (!p) return null;
  const waiting = join.data && !join.data.joined;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{p.organiserFirstName} invited you to {p.name}</CardTitle>
        <CardDescription>{[p.wardName, p.facilityName].filter(Boolean).join(", ")} · {p.memberCount} in the team so far</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {waiting ? (
          <p className="text-sm">Your seat is held. Pay KES 1,000 and you will join {p.name} straight away.</p>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">{props.paidKes >= 1000 ? "You have paid your first step, so you can take a seat now." : "Start with KES 1,000. You join the team as soon as it is paid."}</p>
            <Button onClick={() => join.mutate({ code: props.code })} disabled={join.isPending || p.status === "closed"}>Join {p.name}</Button>
          </>
        )}
        {join.error ? <p className="text-sm text-destructive" role="alert">{join.error.message}</p> : null}
      </CardContent>
    </Card>
  );
}

function NoTeam({ paidKes, nextStepText, onDone }: { paidKes: number; nextStepText: string; onDone: () => void }) {
  const [county, setCounty] = useState("");
  const [search, setSearch] = useState("");
  const [facility, setFacility] = useState<{ id: number; name: string } | null>(null);
  const [ward, setWard] = useState("");
  const [name, setName] = useState("");
  const create = trpc.codeReady.createTeam.useMutation({ onSuccess: onDone });
  const findOpen = trpc.codeReady.joinOpenTeam.useMutation({ onSuccess: onDone });
  const found = trpc.facilities.search.useQuery({ query: search.trim(), county, limit: 12 }, { enabled: !!county && !facility && search.trim().length >= 2 });
  const wards = trpc.codeReady.wards.useQuery({ facilityId: facility?.id }, { enabled: !!facility });
  const canStart = paidKes >= 1000;
  const ready = canStart && !!facility && !!ward && !!name;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Get your ward Code Ready</CardTitle>
        <CardDescription>{canStart ? "Start a team and send the link to your colleagues." : nextStepText}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <div><Label htmlFor="team-country">Country</Label>
            <select id="team-country" className={selectClass} defaultValue="Kenya"><option>Kenya</option></select></div>
          <div><Label htmlFor="team-county">County</Label>
            <select id="team-county" className={selectClass} value={county} onChange={(e) => { setCounty(e.target.value); setFacility(null); setSearch(""); setWard(""); setName(""); }}>
              <option value="">Choose your county</option>
              {KENYA_COUNTIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select></div>
        </div>
        {county ? (
          <div>
            <Label htmlFor="team-facility">Facility</Label>
            {facility ? (
              <div className="flex items-center justify-between gap-2 rounded border p-2 text-sm"><span>{facility.name}</span>
                <Button size="sm" variant="ghost" onClick={() => { setFacility(null); setWard(""); setName(""); }}>Change</Button></div>
            ) : (
              <>
                <Input id="team-facility" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Type part of the name or the MFL code, then pick it" />
                <ul className="max-h-48 overflow-y-auto">
                  {(found.data?.results ?? []).map((f) => (
                    <li key={f.id}><button type="button" className="w-full border-b px-2 py-2 text-left text-sm hover:bg-muted" onClick={() => setFacility({ id: f.id, name: f.name })}>{f.name}{f.mflCode ? <span className="text-xs text-muted-foreground"> (MFL {f.mflCode})</span> : null}</button></li>
                  ))}
                </ul>
                {search.trim().length >= 2 && found.data && !found.data.results.length ? <p className="text-xs text-muted-foreground">Not found in {county}. Check the spelling or try the MFL code. If it is missing, contact support.</p> : null}
              </>
            )}
          </div>
        ) : null}
        {facility ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <div><Label htmlFor="team-ward">Ward or unit</Label>
              <select id="team-ward" className={selectClass} value={ward} onChange={(e) => { setWard(e.target.value); setName(e.target.value ? teamNameOptions(e.target.value)[0] : ""); }}>
                <option value="">Choose your ward</option>
                {(wards.data ?? []).map((w) => <option key={w} value={w}>{w}</option>)}
              </select></div>
            <div><Label htmlFor="team-name">Team name</Label>
              <select id="team-name" className={selectClass} value={name} onChange={(e) => setName(e.target.value)} disabled={!ward}>
                {(ward ? teamNameOptions(ward) : []).map((n) => <option key={n} value={n}>{n}</option>)}
              </select></div>
          </div>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => create.mutate({ name, wardName: ward, facilityId: facility!.id, county, mode: "ward" })} disabled={!ready || create.isPending}>Start my ward's team</Button>
          <Button variant="outline" onClick={() => findOpen.mutate({ county: county || undefined })} disabled={findOpen.isPending}>I have no colleagues. Find me a team</Button>
        </div>
        {!canStart ? <p className="text-xs text-muted-foreground">Starting or joining a team opens with your first {kes(1000)}.</p> : null}
        {[create.error, findOpen.error].filter(Boolean).map((e, i) => <p key={i} className="text-sm text-destructive" role="alert">{e!.message}</p>)}
        {findOpen.data && !findOpen.data.joined ? <p className="text-sm">An open team is waiting for you. Pay KES 1,000 and you join it straight away.</p> : null}
      </CardContent>
    </Card>
  );
}

function TeamCard({ data, onChange }: { data: CodeReadyMe; onChange: () => void }) {
  const team = data.team!;
  const link = teamShareLink(typeof window === "undefined" ? "https://www.paedsresus.com" : window.location.origin, team.team.code);
  const members = team.members;
  const message = teamShareMessage({ teamName: team.team.name, organiserFirstName: members.find((m) => m.isOrganiser)?.firstName ?? "A colleague", link });
  const leave = trpc.codeReady.leave.useMutation({ onSuccess: onChange });
  const move = trpc.codeReady.move.useMutation({ onSuccess: onChange });
  const [moveCode, setMoveCode] = useState("");
  const isOrganiser = team.team.organiserUserId === members.find((m) => m.isYou)?.userId;
  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Users className="h-5 w-5" aria-hidden />{team.team.name}</CardTitle>
          <CardDescription>{[team.team.wardName, team.team.facilityName, team.team.county].filter(Boolean).join(", ")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm">{data.teamLine}</p>
          <ul className="divide-y rounded border text-sm">
            {members.map((m) => (
              <li key={m.userId} className="flex items-center justify-between p-2">
                <span>{m.firstName}{m.isYou ? " (you)" : ""}</span>
                <span className="flex gap-1">{m.isOrganiser ? <Badge variant="secondary">Organiser</Badge> : null}<Badge variant="outline">{kes(m.paidKes)} paid</Badge></span>
              </li>
            ))}
          </ul>
          <div className="space-y-1">
            <Label htmlFor="team-link">Bring a colleague into your cohort</Label>
            <div className="flex gap-2"><Input id="team-link" readOnly value={link} onFocus={(e) => e.currentTarget.select()} />
              <Button asChild variant="outline"><a href={whatsappShareUrl(message)} target="_blank" rel="noreferrer"><MessageCircle className="mr-1 h-4 w-4" aria-hidden />WhatsApp</a></Button></div>
          </div>
        </CardContent>
      </Card>
      <Sessions isOrganiser={isOrganiser} />
      <Card>
        <CardHeader><CardTitle className="text-base">Change team</CardTitle><CardDescription>Your payments stay with you. You can move until your team's hands-on day is booked.</CardDescription></CardHeader>
        <CardContent className="space-y-2">
          <div className="flex gap-2"><Input aria-label="Team code to move to" value={moveCode} onChange={(e) => setMoveCode(e.target.value.toUpperCase())} placeholder="Team code" maxLength={8} />
            <Button variant="outline" onClick={() => move.mutate({ code: moveCode })} disabled={moveCode.length !== 8 || move.isPending}>Move</Button></div>
          <Button variant="ghost" onClick={() => leave.mutate()} disabled={leave.isPending}>Leave this team</Button>
          {[move.error, leave.error].filter(Boolean).map((e, i) => <p key={i} className="text-sm text-destructive" role="alert">{e!.message}</p>)}
        </CardContent>
      </Card>
    </>
  );
}

function Sessions({ isOrganiser }: { isOrganiser: boolean }) {
  const utils = trpc.useUtils();
  const sessions = trpc.codeReady.mySessions.useQuery();
  const [when, setWhen] = useState("");
  const [role, setRole] = useState<(typeof TEAM_ROOM_ROLES)[number]>(TEAM_ROOM_ROLES[0]);
  const schedule = trpc.codeReady.scheduleSession.useMutation({ onSuccess: () => utils.codeReady.mySessions.invalidate() });
  const open = trpc.codeReady.openSessionRoom.useMutation({
    onSuccess: (r) => {
      try { sessionStorage.setItem("acls-team-code", r.roomCode); } catch { /* optional */ }
      utils.codeReady.mySessions.invalidate();
    },
  });
  return (
    <Card>
      <CardHeader><CardTitle className="text-base">Team simulations</CardTitle><CardDescription>Your team's room is private to your team.</CardDescription></CardHeader>
      <CardContent className="space-y-3">
        {isOrganiser ? (
          <div className="flex flex-wrap items-end gap-2">
            <div><Label htmlFor="session-when">Book a time</Label><Input id="session-when" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} /></div>
            <Button onClick={() => schedule.mutate({ scheduledFor: new Date(when) })} disabled={!when || schedule.isPending}>Book</Button>
          </div>
        ) : null}
        <ul className="space-y-2 text-sm">
          {(sessions.data ?? []).map((s) => (
            <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 rounded border p-2">
              <span>{new Date(s.scheduledFor).toLocaleString()}</span>
              {s.roomCode ? <span>Room code <strong className="font-mono tracking-widest">{s.roomCode}</strong>. Join it from <a className="underline" href="/simulation-hub">Simulation Hub</a>.</span> : (
                <span className="flex items-center gap-2">
                  <select aria-label="Your role" className="rounded border p-1" value={role} onChange={(e) => setRole(e.target.value as typeof role)}>{TEAM_ROOM_ROLES.map((r) => <option key={r} value={r}>{r.replace(/_/g, " ")}</option>)}</select>
                  <Button size="sm" onClick={() => open.mutate({ sessionId: s.id, role })} disabled={open.isPending}>Open room</Button>
                </span>
              )}
            </li>
          ))}
        </ul>
        {[schedule.error, open.error].filter(Boolean).map((e, i) => <p key={i} className="text-sm text-destructive" role="alert">{e!.message}</p>)}
      </CardContent>
    </Card>
  );
}
