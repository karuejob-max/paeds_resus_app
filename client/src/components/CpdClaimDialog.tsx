import { useEffect, useRef, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { trpc } from "@/lib/trpc";
import { AlertTriangle, Check, Clock, Copy, ExternalLink, Eye, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { formatNckDate } from "@shared/cpd-nck-form";

interface CpdClaimDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  attendeeId: number;
  eventId: number;
  eventName: string;
  cpdCode: string;
  userEmail: string;
  approvingCouncil?: string | null;
  cpdPoints?: string | number | null;
  /** NCK's claim-by date (YYYY-MM-DD), when the code was recorded with one. */
  claimByDate?: string | null;
}

interface CpdCanvasProps {
  code: string;
  userEmail: string;
}

export function CpdCodeCanvas({ code, userEmail }: CpdCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Clear canvas
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Draw background texture to resist OCR
    ctx.fillStyle = "#f8fafc"; // slate-50
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Draw grid lines
    ctx.strokeStyle = "#e2e8f0"; // slate-200
    ctx.lineWidth = 1;
    for (let x = 10; x < canvas.width; x += 20) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + (Math.random() - 0.5) * 5, canvas.height);
      ctx.stroke();
    }
    for (let y = 10; y < canvas.height; y += 15) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(canvas.width, y + (Math.random() - 0.5) * 5);
      ctx.stroke();
    }

    // Draw faint user watermark diagonally
    ctx.save();
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate(-Math.PI / 15); // subtle rotation
    ctx.font = "italic bold 9px sans-serif";
    ctx.fillStyle = "rgba(100, 116, 139, 0.15)"; // faint slate-500
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    const dateStr = new Date().toLocaleDateString("en-KE");
    const watermarkText = `Matched: ${userEmail} | ${dateStr}`;
    ctx.fillText(watermarkText, 0, -22);
    ctx.fillText(watermarkText, 0, 0);
    ctx.fillText(watermarkText, 0, 22);
    ctx.restore();

    // Draw NCK CPD Code with bold/security font style
    ctx.font = "bold 20px monospace";
    ctx.fillStyle = "#0f172a"; // slate-900
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    
    // Draw text shadow
    ctx.shadowColor = "rgba(0, 0, 0, 0.1)";
    ctx.shadowBlur = 2;
    ctx.shadowOffsetX = 1;
    ctx.shadowOffsetY = 1;

    ctx.fillText(code, canvas.width / 2, canvas.height / 2);
  }, [code, userEmail]);

  return (
    <canvas
      ref={canvasRef}
      width={360}
      height={80}
      className="mx-auto block border border-slate-200 rounded bg-slate-50 shadow-inner select-none pointer-events-none"
      style={{ userSelect: "none", pointerEvents: "none", maxWidth: "100%", height: "auto" }}
    />
  );
}

const NCK_OSP_URL = "https://osp.nckenya.go.ke/";

export default function CpdClaimDialog({
  open,
  onOpenChange,
  attendeeId,
  eventId,
  eventName,
  cpdCode,
  userEmail,
  approvingCouncil,
  cpdPoints,
  claimByDate,
}: CpdClaimDialogProps) {
  const [revealed, setRevealed] = useState(false);
  const [copied, setCopied] = useState(false);

  const logRevealMutation = trpc.cpd.logCpdCodeReveal.useMutation({
    onSuccess: () => setRevealed(true),
    onError: (err) => {
      toast.error(err.message || "Failed to reveal code. Please try again.");
    },
  });

  // Reset state when dialog is closed
  useEffect(() => {
    if (!open) {
      setRevealed(false);
      setCopied(false);
    }
  }, [open]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(cpdCode);
      setCopied(true);
      toast.success("Code copied. Paste it on the NCK portal.");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Couldn't copy. Type the code instead.");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-[480px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">Claim CPD Points</DialogTitle>
          <DialogDescription className="font-medium text-slate-700">
            {eventName}
          </DialogDescription>
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            {cpdPoints ? (
              <Badge variant="outline" className="border-cyan-500/30 text-cyan-600 bg-cyan-50/20 text-xs py-0.5">
                {approvingCouncil ? `${approvingCouncil} approved` : "CPD approved"}: {cpdPoints} points
              </Badge>
            ) : null}
            {claimByDate ? (
              <Badge variant="outline" className="border-emerald-400 text-emerald-800 text-xs py-0.5">
                <Clock className="mr-1 h-3 w-3" />Enter by {formatNckDate(claimByDate)}
              </Badge>
            ) : null}
          </div>
        </DialogHeader>

        <div className="space-y-4 py-1">
          {/* Step 1: the code */}
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
            <p className="mb-2 text-sm font-semibold text-slate-800">1. Get your code</p>
            {!revealed ? (
              <Button onClick={() => logRevealMutation.mutate({ attendeeId, eventId })} disabled={logRevealMutation.isPending} className="w-full">
                {logRevealMutation.isPending ? (
                  <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Opening…</>
                ) : (
                  <><Eye className="mr-2 h-4 w-4" />Show my code</>
                )}
              </Button>
            ) : (
              <div className="space-y-2">
                <div className="max-w-full overflow-hidden"><CpdCodeCanvas code={cpdCode} userEmail={userEmail} /></div>
                <Button variant="outline" className="w-full" onClick={handleCopy}>
                  {copied ? (<><Check className="mr-1.5 h-4 w-4 text-green-600" />Copied</>) : (<><Copy className="mr-1.5 h-4 w-4" />Copy code</>)}
                </Button>
                <p className="text-[11px] leading-snug text-slate-500">
                  This code is only for people who attended. It is marked with your email, and opening it is recorded.
                </p>
              </div>
            )}
          </div>

          {/* Step 2: enter it on NCK */}
          <div className="rounded-lg border border-slate-200 p-4 text-sm text-slate-700">
            <p className="mb-2 font-semibold text-slate-800">2. Enter it on the NCK portal</p>
            <ol className="list-decimal space-y-1.5 pl-5 text-[13px] leading-relaxed">
              <li>Go to <a href={NCK_OSP_URL} target="_blank" rel="noopener noreferrer" className="font-semibold text-primary hover:underline">osp.nckenya.go.ke <ExternalLink className="inline h-3 w-3" /></a> and sign in with your NCK username and password.</li>
              <li>Tap the red <span className="font-semibold">View Courses</span> icon to open the WCEA portal (if you see the NCK logo, tap it).</li>
              <li>Open the menu (three lines, top right) and choose <span className="font-semibold">Live events</span>.</li>
              <li>Enter the 4-character code, tap <span className="font-semibold">Validate</span>, then <span className="font-semibold">Save</span>.</li>
              <li>Complete the short evaluation form. Your points are then claimed.</li>
            </ol>
          </div>

          {/* Step 3: optional self-report */}
          <details className="rounded-lg border border-blue-200 bg-blue-50/40 p-4 text-sm text-slate-700">
            <summary className="cursor-pointer font-semibold text-slate-900">
              3. If the points don't show on your NCK record
            </summary>
            <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-xs leading-relaxed">
              <li>In WCEA, open the menu, choose <span className="font-semibold">Certificates</span>, and export your CPD summary report.</li>
              <li>Back on the NCK portal, open <span className="font-semibold">CPD</span>, then the blue <span className="font-semibold">Self-Reporting Tool</span> and the green <span className="font-semibold">Self-Reporting</span> button.</li>
              <li>Event Category: <span className="font-semibold">Accredited online CPD activities/programs</span>. Event attended: <span className="font-semibold">Online or Webinar or Conference</span>.</li>
              <li>Enter the location and the date you attended, upload the summary report, and choose <span className="font-semibold">Submit for verification</span>.</li>
            </ol>
            <p className="mt-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              NCK can take up to 48 working hours to show the points.
            </p>
          </details>
        </div>

        <DialogFooter className="flex-col-reverse gap-2 sm:flex-row sm:justify-between">
          <Button variant="ghost" onClick={() => onOpenChange(false)} className="text-slate-500">
            Close
          </Button>
          <Button onClick={() => window.open(NCK_OSP_URL, "_blank")} className="w-full sm:w-auto">
            Open NCK portal
            <ExternalLink className="ml-1.5 h-3.5 w-3.5" />
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
