import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { shareCardBlob } from "@/lib/share-card";
import { blsChallengeCard, blsChallengeMessage, challengeCard, challengeMessage } from "@/lib/challenge-card";

type Props = { path: string; scenarioId: string; score: number; seconds?: number; /** "bls" shares a BLS situation (no clock); the default is the ACLS "Run my code". */ kind?: "acls" | "bls"; /** The sharer is on Code Ready: pitch the link as a way to build their team. */ team?: boolean };

/** "Run my code": shares a riddle card plus a link anyone can play with no account. The numbers come from the saved run. */
export function ChallengeShare({ path, scenarioId, score, seconds = 0, kind = "acls", team = false }: Props) {
  const bls = kind === "bls";
  const [busy, setBusy] = useState(false);
  const url = `${window.location.origin}${path}`;
  const message = bls ? blsChallengeMessage(score, url, team) : challengeMessage(score, url, team);
  const whatsapp = () => window.open(`https://wa.me/?text=${encodeURIComponent(message)}`, "_blank", "noopener");
  const copy = async () => {
    try { await navigator.clipboard.writeText(url); toast.success("Challenge link copied"); } catch { toast.error("Could not copy. Select the link and copy it."); }
  };
  const picture = async () => {
    setBusy(true);
    try {
      const blob = await shareCardBlob(bls ? blsChallengeCard({ scenarioId, score }) : challengeCard({ scenarioId, score, seconds }));
      if (!blob) return;
      const file = new File([blob], bls ? "beat-my-score.png" : "run-my-code.png", { type: "image/png" });
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], text: message });
      else {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob); a.download = file.name; a.click();
        URL.revokeObjectURL(a.href);
        toast.success("Picture saved. Post it with your link.");
      }
    } catch { /* the share sheet was closed */ } finally { setBusy(false); }
  };
  return <div className="space-y-2 rounded-lg border border-indigo-300 bg-indigo-50 p-3 text-indigo-950" data-testid="run-my-code">
    <p className="font-semibold">{bls ? "Beat my score: challenge a colleague" : "Run my code: challenge a colleague"}</p>
    <p className="text-sm">They play this same patient in their browser with no signup, then see how they did against your {score}%.{team && " Every colleague who joins from your link becomes part of building your team."}</p>
    <div className="flex flex-wrap gap-2">
      <Button size="sm" onClick={whatsapp}>Challenge on WhatsApp</Button>
      <Button size="sm" variant="outline" disabled={busy} onClick={picture}>Share the riddle card</Button>
      <Button size="sm" variant="outline" onClick={copy}>Copy link</Button>
    </div>
  </div>;
}
