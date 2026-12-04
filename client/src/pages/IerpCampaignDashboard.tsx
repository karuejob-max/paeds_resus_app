import { useState } from "react";
import { FOCUS_RING, useDeepLinkFocus } from "@/lib/deep-link";
import { AlertCircle, CheckCircle2, Eye, FileText, MailCheck, PauseCircle, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";

export default function IerpCampaignDashboard() {
  const [selectedCampaignId, setSelectedCampaignId] = useState<number | null>(null);
  const [name, setName] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const utils = trpc.useUtils();
  const [openingLetterId, setOpeningLetterId] = useState<number | null>(null);
  const [letterLinks, setLetterLinks] = useState<Record<number, string>>({});
  /** Opens the private letter in a new tab. The tab is opened on the click itself so phone and desktop pop-up blockers allow it. */
  const openLetter = async (profileId: number) => {
    setOpeningLetterId(profileId);
    const tab = window.open("", "_blank");
    try {
      const file = await utils.ierp.getInternProfileEvidenceUrl.fetch({ profileId });
      setLetterLinks((m) => ({ ...m, [profileId]: file.url }));
      if (tab) { tab.location.href = file.url; } else { toast.message("Your browser blocked the new tab. Use the \"Open letter\" link next to the name."); }
    } catch (e) {
      tab?.close();
      toast.error(`The letter could not be opened: ${e instanceof Error ? e.message : "please try again"}`);
    } finally {
      setOpeningLetterId(null);
    }
  };
  const [internReviewReason, setInternReviewReason] = useState("");
  const [revokeConfirmation, setRevokeConfirmation] = useState("");
  const REVOKE_PHRASE = "REVOKE IERP VERIFICATION";
  const { data: safety } = trpc.ierpCampaigns.getSafetyStatus.useQuery(undefined, { retry: false });
  const { data: internProfiles, refetch: refetchInternProfiles } = trpc.ierp.listInternProfiles.useQuery(undefined, { retry: false });
  const { data: campaigns, refetch: refetchCampaigns } = trpc.ierpCampaigns.list.useQuery(undefined, { retry: false });
  const preview = trpc.ierpCampaigns.previewAudience.useQuery(
    { campaignId: selectedCampaignId ?? 0 },
    { enabled: selectedCampaignId !== null, retry: false }
  );
  const createDraft = trpc.ierpCampaigns.createDraft.useMutation({
    onSuccess: async (result) => {
      toast.success(`Draft ${result.campaignId} created. Sending remains disabled.`);
      setName(""); setSubject(""); setBody("");
      await refetchCampaigns();
    },
    onError: (error) => toast.error(error.message),
  });
  const pause = trpc.ierpCampaigns.pause.useMutation({
    onSuccess: async () => { toast.success("Campaign paused."); await refetchCampaigns(); },
    onError: (error) => toast.error(error.message),
  });
  const reviewInternProfile = trpc.ierp.reviewInternProfile.useMutation({
    onSuccess: async () => {
      toast.success("Intern profile review saved.");
      setInternReviewReason("");
      setRevokeConfirmation("");
      await refetchInternProfiles();
    },
    onError: (error) => toast.error(error.message),
  });
  const focus = useDeepLinkFocus(internProfiles !== undefined);
  const pendingInternProfiles = internProfiles?.filter((profile) => profile.status === "pending") ?? [];
  const newlyVerifiedInternProfiles = internProfiles?.filter((profile) => profile.status === "verified") ?? [];
  const rejectedInternProfiles = internProfiles?.filter((profile) => profile.status === "rejected" || profile.status === "revoked") ?? [];

  const renderInternProfile = (profile: NonNullable<typeof internProfiles>[number], reviewable: boolean) => (
    <div key={profile.id} id={`focus-internprofile-${profile.id}`} className={`rounded-lg border p-3 ${profile.status === "verified" ? "border-emerald-200 bg-emerald-50/60" : ""} ${focus === `internprofile-${profile.id}` ? FOCUS_RING : ""}`}>
      <div className="flex flex-col gap-2 md:flex-row md:items-start md:justify-between">
        <div className="text-sm">
          <p className="font-medium">{profile.userName ?? "Unnamed learner"} {profile.userEmail ? `· ${profile.userEmail}` : ""}</p>
          <p className="text-xs text-muted-foreground">{profile.designation} · Ref {profile.officialLetterReferenceNumber} · Commenced {new Date(profile.effectiveCommencementDate).toLocaleDateString()}</p>
          <p className="text-xs text-muted-foreground">{profile.status} · {profile.deploymentLetterFileName}</p>
          {profile.status === "verified" && profile.verifiedAt ? <p className="text-xs font-medium text-emerald-800">Verified {new Date(profile.verifiedAt).toLocaleString()}</p> : null}
          {profile.reviewReason && profile.status !== "pending" ? <p className="mt-1 text-xs text-muted-foreground">Review note: {profile.reviewReason}</p> : null}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => void openLetter(profile.id)} disabled={!profile.evidenceAvailable || openingLetterId === profile.id}>{openingLetterId === profile.id ? "Opening…" : "View letter"}</Button>
          {letterLinks[profile.id] ? <a className="self-center text-xs font-medium text-indigo-700 underline" href={letterLinks[profile.id]} target="_blank" rel="noreferrer">Open letter</a> : null}
          {reviewable ? <>
            <Button size="sm" variant="outline" onClick={() => reviewInternProfile.mutate({ profileId: profile.id, decision: "verified", reason: internReviewReason.trim() || "MoH deployment/posting evidence reviewed and accepted." })} disabled={reviewInternProfile.isPending}><CheckCircle2 className="mr-1 h-4 w-4" />Verify</Button>
            <Button size="sm" variant="outline" onClick={() => reviewInternProfile.mutate({ profileId: profile.id, decision: "rejected", reason: internReviewReason.trim() || "Please correct and resubmit the intern evidence." })} disabled={reviewInternProfile.isPending}>Reject</Button>
          </> : profile.status === "verified" ? <>
            <span className="inline-flex items-center rounded-md bg-emerald-100 px-2 py-1 text-xs font-medium text-emerald-800"><CheckCircle2 className="mr-1 h-3.5 w-3.5" />Verified</span>
            <Button size="sm" variant="destructive" onClick={() => reviewInternProfile.mutate({ profileId: profile.id, decision: "revoked", reason: internReviewReason.trim() || "Verification revoked by an administrator; please review your IERP profile." })} disabled={reviewInternProfile.isPending || revokeConfirmation !== REVOKE_PHRASE}>Revoke verification</Button>
          </> : <span className="inline-flex items-center rounded-md bg-slate-100 px-2 py-1 text-xs font-medium text-slate-700">{profile.status}</span>}
        </div>
      </div>
    </div>
  );

  return (
    <main className="container max-w-6xl py-8 space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.22em] text-indigo-700">IERP operations</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight">Paused campaign workspace</h1>
        <p className="mt-2 max-w-3xl text-sm text-muted-foreground">Create templates, inspect consent-safe audiences, and review exclusions. This release cannot send promotional email.</p>
      </div>
      <div className="flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
        <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
        <div><p className="font-semibold">Promotional sending is disabled</p><p className="mt-1">Every campaign is draft or paused. There is no active send worker or release path in this initiative.</p></div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[0.8fr_1.2fr]">
        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2"><MailCheck className="h-5 w-5" />Create a draft</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <Input placeholder="Campaign name" value={name} onChange={(event) => setName(event.target.value)} />
            <Input placeholder="Subject" value={subject} onChange={(event) => setSubject(event.target.value)} />
            <Textarea placeholder="Message body" value={body} onChange={(event) => setBody(event.target.value)} rows={7} />
            <Button
              className="w-full"
              disabled={!name.trim() || !subject.trim() || !body.trim() || createDraft.isPending}
              onClick={() => createDraft.mutate({ name, subject, body, templateVersion: "ierp-v1", audienceFilter: {} })}
            >
              {createDraft.isPending ? "Saving…" : "Save draft"}
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Campaigns</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            {!campaigns?.length ? <p className="text-sm text-muted-foreground">No IERP campaigns yet.</p> : campaigns.map((campaign) => <div key={campaign.id} className="flex flex-col gap-3 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between"><div><p className="font-medium">{campaign.name}</p><p className="text-xs text-muted-foreground">{campaign.scheduleState} · template {campaign.templateVersion}</p></div><div className="flex gap-2"><Button size="sm" variant="outline" onClick={() => { setSelectedCampaignId(campaign.id); void preview.refetch(); }}><Eye className="mr-1 h-4 w-4" />Preview</Button>{campaign.scheduleState !== "paused" && <Button size="sm" variant="outline" onClick={() => pause.mutate({ campaignId: campaign.id })}><PauseCircle className="mr-1 h-4 w-4" />Pause</Button>}</div></div>)}
          </CardContent>
        </Card>
      </div>

      {preview.data && (
        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2"><AlertCircle className="h-5 w-5" />Audience preview — {preview.data.total} IERP enrolments</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-muted-foreground">Eligible: <strong>{preview.data.eligible.length}</strong> · Excluded: <strong>{preview.data.excluded.length}</strong>. Eligibility requires an opted-in IERP preference, a usable email address, no global suppression, and matching filters.</p>
            <div className="grid gap-4 md:grid-cols-2">
              <div className="rounded-lg border border-green-200 bg-green-50 p-3"><p className="text-sm font-semibold text-green-900">Eligible preview</p>{preview.data.eligible.slice(0, 20).map((row) => <p key={row.userId} className="mt-2 text-xs text-green-900">{row.name ?? "Unnamed"} · {row.email}</p>)}</div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3"><p className="text-sm font-semibold text-slate-900">Exclusion reasons</p>{preview.data.excluded.slice(0, 20).map((row) => <p key={row.userId} className="mt-2 text-xs text-slate-700">{row.name ?? "Unnamed"} · {row.reasons.join(", ")}</p>)}</div>
            </div>
            <Button disabled className="w-full sm:w-auto">Promotional sending disabled</Button>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><FileText className="h-5 w-5" />IERP account verification</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">Review the private MoH deployment/posting letter and the structured internship details. Approved accounts are listed separately so the campaign team can immediately identify newly verified learners.</p>
          {!internProfiles?.length ? <p className="text-sm text-muted-foreground">No intern profiles have been submitted.</p> : null}
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-3"><h3 className="font-semibold">Pending review</h3><span className="text-xs text-muted-foreground">{pendingInternProfiles.length}</span></div>
            {!pendingInternProfiles.length ? <p className="text-sm text-muted-foreground">No IERP accounts are waiting for review.</p> : pendingInternProfiles.map((profile) => renderInternProfile(profile, true))}
          </section>
          <section className="space-y-3 border-t pt-4">
            <div className="flex items-center justify-between gap-3"><h3 className="font-semibold text-emerald-800">Newly verified accounts</h3><span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-800">{newlyVerifiedInternProfiles.length}</span></div>
            {!newlyVerifiedInternProfiles.length ? <p className="text-sm text-muted-foreground">No verified IERP accounts yet.</p> : newlyVerifiedInternProfiles.map((profile) => renderInternProfile(profile, false))}
          </section>
          {rejectedInternProfiles.length ? <section className="space-y-3 border-t pt-4"><div className="flex items-center justify-between gap-3"><h3 className="font-semibold text-red-800">Rejected or revoked</h3><span className="text-xs text-muted-foreground">{rejectedInternProfiles.length}</span></div>{rejectedInternProfiles.map((profile) => renderInternProfile(profile, false))}</section> : null}
          <Input value={internReviewReason} onChange={(event) => setInternReviewReason(event.target.value)} placeholder="Review reason (required for a correction decision)" />
          {newlyVerifiedInternProfiles.length ? <div className="rounded-md border border-red-200 bg-red-50 p-3"><p className="text-sm font-medium text-red-900">Correct a mistaken verification</p><p className="mt-1 text-xs text-red-800">Type <strong>{REVOKE_PHRASE}</strong> before the Revoke verification button becomes active.</p><Input className="mt-2" value={revokeConfirmation} onChange={(event) => setRevokeConfirmation(event.target.value)} placeholder={REVOKE_PHRASE} aria-label="IERP revoke verification confirmation" /></div> : null}
        </CardContent>
      </Card>

      {safety && <p className="text-xs text-muted-foreground">Safety status: {safety.promotionalSendingEnabled ? "enabled" : "disabled"}; allowed states: {safety.allowedScheduleStates.join(" / ")}.</p>}
    </main>
  );
}
