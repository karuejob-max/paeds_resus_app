import { useState } from "react";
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
import { CodeReadyPayCard } from "@/components/CodeReadyPayCard";
import { CodeReadyHandsOnCard, CodeReadyStepsCard } from "@/components/CodeReadyHandsOn";
import CadreProgressiveSelector from "@/components/CadreProgressiveSelector";
import { FacilityPicker, type FacilitySelection } from "@/components/FacilityPicker";
import { KENYA_COUNTIES } from "@shared/kenya-counties";
import { founderLink, founderShareMessage, whatsappShareUrl } from "@shared/code-ready-teams";
import { teamNameOptions as validatedTeamNameOptions } from "@shared/code-ready-team-form";
import { TEAM_ROOM_ROLES } from "@shared/acls-team-room";

type CodeReadyMe = inferRouterOutputs<AppRouter>["codeReady"]["me"];
const kes = (n: number) => `KES ${n.toLocaleString("en-KE")}`;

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
      {data.reconciliation?.financiallyAmbiguous ? <ReconciliationReviewCard /> : null}
      {data.paidKes > 0 ? <ParticipantProfileCard /> : null}
      {!data.team && !linkCode ? <ColleaguesCard colleagues={data.colleagues} /> : null}
      {data.team ? <ReadinessCard code={data.team.team.code} /> : null}
      <RewardsCard rewards={data.rewards} />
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
        data.legacy.pay && !data.reconciliation?.financiallyAmbiguous ? <CodeReadyPayCard key={`${data.paidKes}-${data.legacy.keepsAclsCard}`} nextStepText={data.legacy.pay.wording} paidKes={data.paidKes} range={data.legacy.pay} onPaid={refresh} /> : null
      ) : data.nextStep && !offer.data ? <CodeReadyPayCard key={data.paidKes} nextStepText={data.nextStep} paidKes={data.paidKes} onPaid={refresh} /> : null}
      {data.team ? <TeamCard data={data} onChange={refresh} /> : !linkCode ? <NoTeam data={data} onDone={refresh} /> : null}
      <CodeReadyAddOns canBuy={data.paidKes > 0} />
    </div>
  );
}

function ParticipantProfileCard() {
  const confirm = trpc.codeReady.confirmParticipantProfile.useMutation();
  const [cadre, setCadre] = useState("");
  const [cadreOther, setCadreOther] = useState("");
  const [subSpecialty, setSubSpecialty] = useState("");
  const [county, setCounty] = useState("");
  const [affiliationStatus, setAffiliationStatus] = useState<"not_provided" | "not_affiliated" | "self_declared">("not_provided");
  const [affiliationLabel, setAffiliationLabel] = useState("");
  const submit = () => confirm.mutate({ cadre, cadreOther: cadreOther || undefined, county: county || undefined, affiliationStatus, affiliationLabel: affiliationLabel || undefined });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Confirm your participant profile</CardTitle>
        <CardDescription>These details prefill your paid Code Ready journey. Your confirmed enrolment snapshot is retained for historical reporting.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <CadreProgressiveSelector value={cadre} onChange={setCadre} cadreOtherValue={cadreOther} onCadreOtherChange={setCadreOther} subSpecialtyValue={subSpecialty} onSubSpecialtyChange={setSubSpecialty} />
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5"><Label>County (optional)</Label><select className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm" value={county} onChange={event => setCounty(event.target.value)}><option value="">Select county</option>{KENYA_COUNTIES.map(item => <option key={item} value={item}>{item}</option>)}</select></div>
          <div className="space-y-1.5"><Label>Hospital affiliation</Label><select className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm" value={affiliationStatus} onChange={event => setAffiliationStatus(event.target.value as typeof affiliationStatus)}><option value="not_provided">Prefer not to say</option><option value="not_affiliated">Not affiliated with a hospital</option><option value="self_declared">I am affiliated with a hospital</option></select></div>
        </div>
        {affiliationStatus === "self_declared" ? <div className="space-y-1.5"><Label>Hospital or facility name</Label><Input value={affiliationLabel} onChange={event => setAffiliationLabel(event.target.value)} placeholder="Start typing your hospital name" /></div> : null}
        <Button disabled={confirm.isPending || !cadre || (affiliationStatus === "self_declared" && !affiliationLabel.trim())} onClick={submit}>{confirm.isPending ? "Saving…" : "Save participant profile"}</Button>
        {confirm.isSuccess ? <p className="text-sm text-emerald-700" role="status">Profile confirmed and paid enrolment snapshot recorded.</p> : null}
        {confirm.error ? <p className="text-sm text-destructive" role="alert">{confirm.error.message}</p> : null}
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
        <CardDescription>This is your transferred IERP/NERP agreement, not a new Code Ready price. What you paid counts, and nothing you had open has closed.</CardDescription>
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

function ReconciliationReviewCard() {
  return <Card className="border-amber-400 bg-amber-50/60" role="status">
    <CardHeader><CardTitle className="text-base">Account review required — payment paused</CardTitle><CardDescription>Older programme or payment records affect this account.</CardDescription></CardHeader>
    <CardContent className="text-sm"><p>Please do not make another payment until the pathway and balance are confirmed. Your learning evidence remains preserved.</p></CardContent>
  </Card>;
}

/** Whoever shared a link and whoever followed it train in one team. Tells each side what is happening. */
function ColleaguesCard({ colleagues }: { colleagues?: CodeReadyMe["colleagues"] }) {
  const invitedBy = colleagues?.invitedBy;
  const waiting = colleagues?.waiting ?? [];
  if (!invitedBy && !waiting.length) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{waiting.length ? "Your colleagues are waiting for your team" : `You came through ${invitedBy!.firstName}'s link`}</CardTitle>
        <CardDescription>
          {waiting.length
            ? "Start your team below and they take a seat in it. Each pays their own way."
            : invitedBy!.hasTeam
              ? `You take a seat in ${invitedBy!.firstName}'s team as soon as you pay your first KES 1,000.`
              : `${invitedBy!.firstName} has not started the team yet. You join it the moment they do, or you can join an open team below.`}
        </CardDescription>
      </CardHeader>
      {waiting.length ? (
        <CardContent className="text-sm">
          <ul className="divide-y rounded border">
            {waiting.map((w, i) => <li key={i} className="flex items-center justify-between p-2"><span>{w.firstName}</span><Badge variant="outline">{kes(w.paidKes)} paid</Badge></li>)}
          </ul>
        </CardContent>
      ) : null}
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

function NoTeam({ data, onDone }: { data: CodeReadyMe; onDone: () => void }) {
  const origin = typeof window === "undefined" ? "https://www.paedsresus.com" : window.location.origin;
  const link = founderLink(origin, data.refCode);
  const message = founderShareMessage({ firstName: data.firstName, link });
  const start = trpc.codeReady.startMyTeam.useMutation({ onSuccess: onDone });
  const create = trpc.codeReady.createTeam.useMutation({ onSuccess: onDone });
  const findOpen = trpc.codeReady.joinOpenTeam.useMutation({ onSuccess: onDone });
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><Users className="h-5 w-5" aria-hidden />{data.firstName}'s team</CardTitle>
        <CardDescription>Your team is waiting for you. Everyone who joins Code Ready through your link is in it, whichever ward or hospital they work in.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="space-y-1">
          <Label htmlFor="founder-link">Your link</Label>
          <div className="flex gap-2"><Input id="founder-link" readOnly value={link} onFocus={(e) => e.currentTarget.select()} />
            <Button asChild variant="outline"><a href={whatsappShareUrl(message)} target="_blank" rel="noreferrer"><MessageCircle className="mr-1 h-4 w-4" aria-hidden />WhatsApp</a></Button></div>
        </div>
        <div className="flex flex-wrap gap-2">
          <TeamSetupForm onCreate={(input) => create.mutate(input)} isPending={create.isPending} />
          <Button variant="outline" onClick={() => start.mutate()} disabled={start.isPending}>Start without adding a place</Button>
          <Button variant="outline" onClick={() => findOpen.mutate({})} disabled={findOpen.isPending}>I have no colleagues. Find me a team</Button>
        </div>
        {[start.error, create.error, findOpen.error].filter(Boolean).map((e, i) => <p key={i} className="text-sm text-destructive" role="alert">{e!.message}</p>)}
        {findOpen.data && !findOpen.data.joined ? <p className="text-sm">An open team is waiting for you. Pay KES 1,000 and you join it straight away.</p> : null}
      </CardContent>
    </Card>
  );
}

function TeamSetupForm({ onCreate, isPending }: { onCreate: (input: { name: string; facilityId?: number; wardName?: string; county?: string; mode: "ward" | "open_local" | "open_online" }) => void; isPending: boolean }) {
  const [mode, setMode] = useState<"ward" | "open_local" | "open_online">("ward");
  const [facility, setFacility] = useState<FacilitySelection | null>(null);
  const [county, setCounty] = useState("");
  const [ward, setWard] = useState("");
  const [name, setName] = useState("");
  const wards = trpc.codeReady.wards.useQuery({ facilityId: facility?.facilityId }, { enabled: mode !== "open_online", retry: false });
  const availableWards = wards.data ?? [];
  const availableNames = validatedTeamNameOptions(ward);
  const needsPlace = mode !== "open_online";
  const selectedCounty = facility?.county ?? county;
  const valid = name.length > 0 && (!needsPlace || (Boolean(facility) && Boolean(ward))) && Boolean(selectedCounty || mode === "open_online");

  return (
    <div className="w-full space-y-3 rounded-md border bg-background p-3 text-left">
      <p className="text-sm font-medium">Set up your team</p>
      <p className="text-xs text-muted-foreground">Use the official facility list where possible. This makes your team easier to match to the right hospital later.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="team-mode">Team type</Label>
          <select id="team-mode" className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm" value={mode} onChange={(event) => { setMode(event.target.value as typeof mode); setName(""); }}>
            <option value="ward">My ward or unit</option>
            <option value="open_local">Open team near my facility</option>
            <option value="open_online">Online team</option>
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="team-county">County</Label>
          <select id="team-county" className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm" value={selectedCounty} onChange={(event) => setCounty(event.target.value)} disabled={Boolean(facility)}>
            <option value="">Select county</option>
            {KENYA_COUNTIES.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
        </div>
      </div>
      {needsPlace ? <FacilityPicker value={facility} onChange={(next) => { setFacility(next); if (next?.county) setCounty(next.county); setWard(""); setName(""); }} required showProfileHint={false} /> : null}
      {needsPlace ? <div className="space-y-1.5"><Label htmlFor="team-ward">Ward or unit</Label><select id="team-ward" className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm" value={ward} onChange={(event) => { setWard(event.target.value); setName(""); }} disabled={!facility || wards.isLoading}><option value="">{wards.isLoading ? "Loading wards…" : "Select ward or unit"}</option>{availableWards.map((item) => <option key={item} value={item}>{item}</option>)}</select></div> : null}
      <div className="space-y-1.5"><Label htmlFor="team-name">Team name</Label><select id="team-name" className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm" value={name} onChange={(event) => setName(event.target.value)} disabled={needsPlace && !ward}><option value="">Select a team name</option>{availableNames.map((item) => <option key={item} value={item}>{item}</option>)}</select></div>
      <Button onClick={() => onCreate({ name, facilityId: facility?.facilityId, wardName: ward || undefined, county: selectedCounty || undefined, mode })} disabled={!valid || isPending}>{isPending ? "Creating…" : "Create this team"}</Button>
    </div>
  );
}

/** What the founder earns: colleagues who paid, credit, and the free courses. */
function ReadinessCard({ code }: { code: string }) {
  const q = trpc.codeReady.readiness.useQuery(undefined, { retry: false });
  const r = q.data;
  if (!r) return null;
  const until = r.validUntilMs ? new Date(r.validUntilMs).toLocaleDateString("en-KE", { day: "numeric", month: "long", year: "numeric" }) : null;
  return (
    <Card data-testid="readiness-card">
      <CardHeader>
        <CardTitle className="text-base">{r.ready ? "Your team is Code Ready" : r.lapsed ? "Your Code Ready status has lapsed" : "Becoming a Code Ready team"}</CardTitle>
        <CardDescription>
          {r.ready ? `Valid until ${until}. ` : r.lapsed ? `It ran out on ${until}. Sign off a new hands-on day to renew it. ` : ""}
          {r.place ? `Place: ${r.place} (named by your team, not checked by Paeds Resus).` : ""}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="space-y-1 text-sm">
          {r.checks.map((c) => (
            <li key={c.key} className={c.done ? "" : "text-muted-foreground"}>{c.done ? "Done: " : "Still to do: "}{c.label} ({c.detail})</li>
          ))}
        </ul>
        <a className="mt-3 inline-block text-sm underline" href={`/code-ready/team-check/${code}`}>Open the public check page (printable)</a>
      </CardContent>
    </Card>
  );
}

function RewardsCard({ rewards }: { rewards?: CodeReadyMe["rewards"] }) {
  if (!rewards) return null;
  const { perColleagueKes, capKes, qualifyingKes, colleaguesJoined, colleaguesCredited, earnedKes } = rewards;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Your team rewards</CardTitle>
        <CardDescription>
          {perColleagueKes > 0 ? `Each qualifying colleague who pays ${kes(qualifyingKes)} takes ${kes(perColleagueKes)} off your Code Ready balance, up to ${kes(capKes)}. ` : ""}2 qualifying colleagues give you free access to Paeds Resus PALS learning and simulations; 5 add Paeds Resus NRP learning and simulations. These are Paeds Resus certificates, not AHA provider courses or AHA eCards.
        </CardDescription>
      </CardHeader>
      <CardContent className="text-sm">
        {colleaguesCredited >= 2 ? <p className="mb-2"><Badge>Code Ready Founder</Badge> <span className="text-muted-foreground">You brought in 2 colleagues who paid.</span></p> : null}
        <p>{colleaguesJoined} joined through your link. {colleaguesCredited} {colleaguesCredited === 1 ? "has" : "have"} paid {kes(qualifyingKes)}.{perColleagueKes > 0 ? ` You have earned ${kes(earnedKes)} credit.` : ""}</p>
      </CardContent>
    </Card>
  );
}

function TeamCard({ data, onChange }: { data: CodeReadyMe; onChange: () => void }) {
  const team = data.team!;
  const link = founderLink(typeof window === "undefined" ? "https://www.paedsresus.com" : window.location.origin, data.refCode);
  const members = team.members;
  const message = founderShareMessage({ firstName: data.firstName, link });
  const rename = trpc.codeReady.renameTeam.useMutation({ onSuccess: onChange });
  const [newName, setNewName] = useState("");
  const leave = trpc.codeReady.leave.useMutation({ onSuccess: onChange });
  const move = trpc.codeReady.move.useMutation({ onSuccess: onChange });
  const [moveCode, setMoveCode] = useState("");
  const isOrganiser = team.team.organiserUserId === members.find((m) => m.isYou)?.userId;
  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Users className="h-5 w-5" aria-hidden />{team.team.name}</CardTitle>
          <CardDescription>{[team.team.wardName, team.team.facilityName, team.team.county].filter(Boolean).join(", ")}{isOrganiser ? " You founded this team." : ""}</CardDescription>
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
          {data.colleagues?.held?.length ? <p className="text-sm">Waiting for their first payment: {data.colleagues.held.map((h) => h.firstName).join(", ")}. They join as soon as it lands.</p> : null}
          {isOrganiser ? (
            <div className="flex gap-2">
              <Input aria-label="New team name" value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Rename your team (optional)" maxLength={40} />
              <Button variant="outline" onClick={() => rename.mutate({ name: newName }, { onSuccess: () => setNewName("") })} disabled={newName.trim().length < 2 || rename.isPending}>Rename</Button>
            </div>
          ) : null}
          {rename.error ? <p className="text-sm text-destructive" role="alert">{rename.error.message}</p> : null}
          <div className="space-y-1">
            <Label htmlFor="team-link">Bring a colleague into your team</Label>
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
      <CardHeader><CardTitle className="text-base">Team sessions</CardTitle><CardDescription>Optional collaborative sessions for your team. Your team's room is private to your team.</CardDescription></CardHeader>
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
