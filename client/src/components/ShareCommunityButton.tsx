import { Copy, MessageCircle, Share2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

export function communityShareUrl(origin: string): string {
  return `${origin}/code-ready-community`;
}

export function communityShareMessage(url: string): string {
  return `Join me for free Paeds Resus Community Simulations. Practise BLS and ACLS readiness with other healthcare professionals — no certification or payment required for these sessions. ${url}`;
}

export function whatsappShareUrl(message: string): string {
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}

export default function ShareCommunityButton({ compact = false }: { compact?: boolean }) {
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  const url = communityShareUrl(origin);
  const message = communityShareMessage(url);
  const canNativeShare = typeof navigator !== "undefined" && !!navigator.share;

  const shareWhatsApp = () => {
    window.open(whatsappShareUrl(message), "_blank", "noopener,noreferrer");
  };

  const shareNative = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title: "Paeds Resus Community Simulations", text: message, url });
      } catch {
        // The user may have dismissed the native share sheet; no error is needed.
      }
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Community simulations link copied");
    } catch {
      toast.error("Could not copy the link. Please copy the page address from your browser.");
    }
  };

  return (
    <div className="flex flex-wrap gap-2" data-testid="community-share-actions">
      <Button type="button" className="min-h-10 bg-[#128c7e] text-white hover:bg-[#0d766b]" onClick={shareWhatsApp}>
        <MessageCircle className="mr-2 h-4 w-4" />
        {compact ? "Share on WhatsApp" : "Invite on WhatsApp"}
      </Button>
      <Button type="button" variant="outline" className="min-h-10" onClick={shareNative}>
        {canNativeShare ? <Share2 className="mr-2 h-4 w-4" /> : <Copy className="mr-2 h-4 w-4" />}
        {canNativeShare ? "Share link" : "Copy link"}
      </Button>
    </div>
  );
}
