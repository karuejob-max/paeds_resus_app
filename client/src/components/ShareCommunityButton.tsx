import { Copy, MessageCircle, Share2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { founderLink } from "@shared/code-ready-teams";

export function communityShareUrl(origin: string): string {
  return `${origin}/code-ready-community`;
}

export function communityShareMessage(url: string): string {
  return `Join me for free Paeds Resus Community Simulations. Practise BLS and ACLS readiness with other healthcare professionals — no certification or payment required for these sessions. ${url}`;
}

export function codeReadyReferralUrl(origin: string, referralCode: string): string {
  return founderLink(origin, referralCode);
}

export function codeReadyReferralMessage(url: string): string {
  return `Invite a colleague to join your paid Code Ready team. Their first payment must be a qualifying payment before referral credit is added. ${url}`;
}

export function whatsappShareUrl(message: string): string {
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}

type ShareMode = "community" | "code_ready_referral";

export default function ShareCommunityButton({ compact = false, mode = "community", referralCode }: { compact?: boolean; mode?: ShareMode; referralCode?: string | null }) {
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  const isReferral = mode === "code_ready_referral" && !!referralCode;
  const url = isReferral ? codeReadyReferralUrl(origin, referralCode!) : communityShareUrl(origin);
  const message = isReferral ? codeReadyReferralMessage(url) : communityShareMessage(url);
  const canNativeShare = typeof navigator !== "undefined" && !!navigator.share;

  const shareWhatsApp = () => {
    const popup = window.open(whatsappShareUrl(message), "_blank", "noopener,noreferrer");
    if (!popup) {
      const copy = navigator.clipboard?.writeText(url);
      if (!copy) {
        toast.error("Sharing was blocked. Please copy the link from your browser.");
        return;
      }
      void copy.then(
        () => toast.success("Sharing was blocked, so the link was copied instead."),
        () => toast.error("Sharing was blocked. Please copy the link from your browser.")
      );
    }
  };

  const shareNative = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title: isReferral ? "Join Paeds Resus Code Ready" : "Paeds Resus Community Simulations", text: message.replace(` ${url}`, ""), url });
      } catch {
        // The user may have dismissed the native share sheet; no error is needed.
      }
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      toast.success(isReferral ? "Code Ready referral link copied" : "Community simulations link copied");
    } catch {
      toast.error("Could not copy the link. Please copy the page address from your browser.");
    }
  };

  return (
    <div className="flex flex-wrap gap-2" data-testid="community-share-actions">
      <Button type="button" className="min-h-10 bg-[#128c7e] text-white hover:bg-[#0d766b]" onClick={shareWhatsApp}>
        <MessageCircle className="mr-2 h-4 w-4" />
        {isReferral ? (compact ? "Invite for Code Ready" : "Invite to Code Ready — counts toward rewards") : (compact ? "Share on WhatsApp" : "Invite on WhatsApp")}
      </Button>
      <Button type="button" variant="outline" className="min-h-10" onClick={shareNative}>
        {canNativeShare ? <Share2 className="mr-2 h-4 w-4" /> : <Copy className="mr-2 h-4 w-4" />}
        {canNativeShare ? (isReferral ? "Share referral link" : "Share link") : "Copy link"}
      </Button>
    </div>
  );
}
