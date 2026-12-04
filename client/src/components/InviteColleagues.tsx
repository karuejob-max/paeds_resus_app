import { useState } from "react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { shareCardBlob, type ShareCardContent } from "@/lib/share-card";

type Props = {
  /** What the learner actually achieved, drawn on the picture. Omit for a plain invite. */
  achievement?: ShareCardContent;
  title?: string;
};

/** Invite link plus an optional shareable achievement picture. Uses WhatsApp, the phone's share sheet, or a download. */
export function InviteColleagues({ achievement, title = "Bring a colleague" }: Props) {
  const mine = trpc.referralProgram.mine.useQuery(undefined, { retry: false });
  const [busy, setBusy] = useState(false);
  if (!mine.data) return null;
  const { link, joined } = mine.data;
  const message = achievement
    ? `${achievement.headline} on Paeds Resus. Train with me: ${link}`
    : `I train on Paeds Resus, practical paediatric and adult life support practice. Join me: ${link}`;

  const copy = async () => {
    try { await navigator.clipboard.writeText(link); toast.success("Link copied"); } catch { toast.error("Could not copy. Select the link and copy it."); }
  };
  const whatsapp = () => window.open(`https://wa.me/?text=${encodeURIComponent(message)}`, "_blank", "noopener");
  const sharePicture = async () => {
    if (!achievement) return;
    setBusy(true);
    try {
      const blob = await shareCardBlob(achievement);
      if (!blob) return;
      const file = new File([blob], "paeds-resus-achievement.png", { type: "image/png" });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], text: message });
      } else {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob); a.download = file.name; a.click();
        URL.revokeObjectURL(a.href);
        toast.success("Picture saved. Attach it to your post or message.");
      }
    } catch { /* the person closed the share sheet */ } finally { setBusy(false); }
  };

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">{title}</CardTitle>
        <CardDescription>Share your link with colleagues you train or work with. When they register through it, you will see the count here.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="break-all rounded-md border bg-slate-50 p-2 text-sm" data-testid="invite-link">{link}</div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={whatsapp}>Share on WhatsApp</Button>
          <Button size="sm" variant="outline" onClick={copy}>Copy link</Button>
          {achievement && <Button size="sm" variant="outline" disabled={busy} onClick={sharePicture}>Share my result as a picture</Button>}
        </div>
        <p className="text-xs text-slate-500">{joined === 0 ? "No one has joined through your link yet." : `${joined} colleague${joined === 1 ? " has" : "s have"} joined through your link.`}</p>
      </CardContent>
    </Card>
  );
}
