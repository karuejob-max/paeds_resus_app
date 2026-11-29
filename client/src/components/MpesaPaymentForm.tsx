import { useState, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { trpc } from "@/lib/trpc";
import { formatKenyanPhoneForDisplay, normalizeKenyanPhoneNumber } from "@shared/kenyan-phone";
import { AlertCircle, CheckCircle2, Loader2, Phone } from "lucide-react";

interface MpesaPaymentFormProps {
  courseId: string;
  courseName: string;
  amount: number;
  enrollmentId?: number;
  initialPhoneNumber?: string;
  nerpOfferEnrollmentId?: number;
  installmentNumber?: number;
  /** BLS + ACLS combo: one payment for both courses. */
  bundleCode?: "bls_acls";
  minAmount?: number;
  maxAmount?: number;
  allowCustomAmount?: boolean;
  /** Called once when payment is confirmed (webhook/poll), not when STK is only initiated. */
  onPaymentComplete?: () => void;
  onPaymentError?: (error: string) => void;
}

export function MpesaPaymentForm({
  courseId,
  courseName,
  amount,
  enrollmentId,
  initialPhoneNumber,
  nerpOfferEnrollmentId,
  installmentNumber,
  bundleCode,
  minAmount,
  maxAmount,
  allowCustomAmount = false,
  onPaymentComplete,
  onPaymentError,
}: MpesaPaymentFormProps) {
  const utils = trpc.useUtils();
  const completionNotified = useRef(false);
  const [phoneNumber, setPhoneNumber] = useState(() => formatKenyanPhoneForDisplay(initialPhoneNumber));
  const [isLoading, setIsLoading] = useState(false);
  const [paymentStatus, setPaymentStatus] = useState<"idle" | "processing" | "success" | "error">("idle");
  const [statusMessage, setStatusMessage] = useState("");
  const [checkoutRequestID, setCheckoutRequestID] = useState("");
  const [pollEnrollmentId, setPollEnrollmentId] = useState<number | null>(null);
  /** Delay STK status polling so Daraja can register the checkout before we query (avoids false failures before the phone prompt). */
  const [pollGateReady, setPollGateReady] = useState(false);
  const [customAmount, setCustomAmount] = useState(String(amount));

  useEffect(() => {
    setCustomAmount(String(amount));
  }, [amount]);

  useEffect(() => {
    if (paymentStatus === "idle") {
      setPhoneNumber(formatKenyanPhoneForDisplay(initialPhoneNumber));
    }
  }, [initialPhoneNumber, paymentStatus]);

  useEffect(() => {
    if (paymentStatus !== "processing") {
      setPollGateReady(false);
      return;
    }
    if (!checkoutRequestID && !pollEnrollmentId) {
      setPollGateReady(false);
      return;
    }
    setPollGateReady(false);
    const t = window.setTimeout(() => setPollGateReady(true), 2500);
    return () => window.clearTimeout(t);
  }, [paymentStatus, checkoutRequestID, pollEnrollmentId]);

  const { data: checkoutPoll } = trpc.mpesa.getPaymentByCheckoutRequestId.useQuery(
    { checkoutRequestID },
    {
      enabled: paymentStatus === "processing" && checkoutRequestID.length > 0 && pollGateReady,
      refetchInterval: (q) => {
        const s = q.state.data?.status;
        if (s === "completed" || s === "failed") return false;
        return 5000;
      },
    }
  );

  const { data: enrollmentPoll } = trpc.mpesa.getPaymentStatusForEnrollment.useQuery(
    { enrollmentId: pollEnrollmentId! },
    {
      enabled:
        paymentStatus === "processing" && !!pollEnrollmentId && !checkoutRequestID && pollGateReady,
      refetchInterval: (q) => {
        const s = q.state.data?.paymentStatus ?? q.state.data?.enrollmentPaymentStatus;
        if (s === "completed" || s === "failed") return false;
        return 5000;
      },
    }
  );

  useEffect(() => {
    if (paymentStatus !== "processing") return;

    if (checkoutPoll?.found && checkoutPoll.status === "completed") {
      setPaymentStatus("success");
      setStatusMessage("Payment received. Thank you!");
      return;
    }
    if (checkoutPoll?.found && checkoutPoll.status === "failed") {
      setPaymentStatus("error");
      setStatusMessage("Payment was not completed. You can try again.");
      onPaymentError?.("Payment failed");
    }
  }, [checkoutPoll, paymentStatus, onPaymentError]);

  useEffect(() => {
    if (paymentStatus !== "processing" || checkoutRequestID) return;
    if (!enrollmentPoll?.ok) return;

    const pay = enrollmentPoll.paymentStatus;
    const enr = enrollmentPoll.enrollmentPaymentStatus;
    if (pay === "completed" || enr === "completed") {
      setPaymentStatus("success");
      setStatusMessage("Payment received. Thank you!");
    } else if (pay === "failed") {
      setPaymentStatus("error");
      setStatusMessage("Payment was not completed.");
      onPaymentError?.("Payment failed");
    }
  }, [enrollmentPoll, paymentStatus, checkoutRequestID, onPaymentError]);

  useEffect(() => {
    if (paymentStatus !== "success" || completionNotified.current) return;
    completionNotified.current = true;
    onPaymentComplete?.();
  }, [paymentStatus, onPaymentComplete]);

  const checkPaymentNow = () => {
    setPollGateReady(true);
    void utils.mpesa.getPaymentByCheckoutRequestId.invalidate();
    void utils.mpesa.getPaymentStatusForEnrollment.invalidate();
  };

  const warmDarajaAuth = trpc.mpesa.warmDarajaAuth.useMutation();
  const warmDarajaOnce = useRef(false);
  useEffect(() => {
    if (warmDarajaOnce.current) return;
    warmDarajaOnce.current = true;
    warmDarajaAuth.mutate();
  }, [warmDarajaAuth]);

  const initiatePaymentMutation = trpc.mpesa.initiatePayment.useMutation({
    onSuccess: (data) => {
      if (data.success) {
        setPaymentStatus("processing");
        setStatusMessage(
          "Request accepted—check your phone for the M-Pesa PIN prompt. It usually appears within seconds; on busy networks or after the server has been idle it can take 1–3 minutes. Waiting for confirmation…"
        );
        const ck = data.checkoutRequestID || "";
        setCheckoutRequestID(ck);
        if (data.enrollmentId) {
          setPollEnrollmentId(data.enrollmentId);
        }
      } else {
        setPaymentStatus("error");
        setStatusMessage(data.error || "Payment initiation failed");
        onPaymentError?.(data.error || "Payment initiation failed");
      }
      setIsLoading(false);
    },
    onError: (error) => {
      const raw = error.message || "Payment initiation failed";
      const isNetworkError = /Failed to fetch|NetworkError|Load failed/i.test(raw);
      const message = isNetworkError
        ? "Could not reach the payments server. Check your connection, refresh, or use bank transfer."
        : raw;
      setPaymentStatus("error");
      setStatusMessage(message);
      onPaymentError?.(message);
      setIsLoading(false);
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    const normalizedPhone = normalizeKenyanPhoneNumber(phoneNumber);
    if (!normalizedPhone) {
      setStatusMessage("Enter a valid Kenyan mobile number, for example 254712345678, +254712345678, or 0712345678.");
      return;
    }
    const payableAmount = allowCustomAmount ? Number(customAmount) : amount;
    if (!Number.isFinite(payableAmount) || payableAmount <= 0) {
      setStatusMessage("Enter a payment amount greater than zero.");
      setPaymentStatus("error");
      return;
    }
    if (minAmount !== undefined && payableAmount < minAmount) {
      setStatusMessage(`The minimum payment is KES ${minAmount.toLocaleString()}.`);
      setPaymentStatus("error");
      return;
    }
    if (maxAmount !== undefined && payableAmount > maxAmount) {
      setStatusMessage(`Your remaining balance is KES ${maxAmount.toLocaleString()}.`);
      setPaymentStatus("error");
      return;
    }

    setPhoneNumber(normalizedPhone);
    setIsLoading(true);
    setPaymentStatus("processing");
    setStatusMessage(
      "Contacting M-Pesa… If this is the first payment after a quiet period, the server may need a moment to wake up—usually under a minute."
    );
    setCheckoutRequestID("");
    setPollEnrollmentId(enrollmentId ?? null);

    initiatePaymentMutation.mutate({
      phoneNumber: normalizedPhone,
      amount: payableAmount,
      courseId,
      courseName,
                ...(enrollmentId !== undefined && { enrollmentId }),
          ...(nerpOfferEnrollmentId !== undefined && { nerpOfferEnrollmentId }),
          ...(installmentNumber !== undefined && { installmentNumber }),
          ...(bundleCode !== undefined && { bundleCode }),

    });
  };

  return (
    <Card className="w-full max-w-md">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Phone className="w-5 h-5 text-brand-orange" />
          M-Pesa Payment
        </CardTitle>
        <CardDescription>Pay for {courseName}</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="p-4 bg-brand-surface/80 rounded-lg border border-border/60">
            <p className="text-sm text-muted-foreground">Amount to Pay</p>
            {allowCustomAmount ? (
              <Input
                type="number"
                min={minAmount ?? 1}
                max={maxAmount}
                step="1"
                value={customAmount}
                onChange={(e) => setCustomAmount(e.target.value)}
                disabled={isLoading || paymentStatus === "success"}
                className="mt-2 text-2xl font-bold"
                aria-label="NERP payment amount in Kenyan shillings"
              />
            ) : (
              <p className="text-3xl font-bold text-foreground">
                <span className="text-brand-orange">KES {amount.toLocaleString()}</span>
              </p>
            )}
            {allowCustomAmount && <p className="mt-2 text-xs text-muted-foreground">Pay any amount up to KES {maxAmount?.toLocaleString()}. Your first payment must be at least KES {minAmount?.toLocaleString()}.</p>}
          </div>

          <div>
            <label className="block text-sm font-medium text-foreground mb-2">M-Pesa Phone Number</label>
            <Input
              type="tel"
              placeholder="254712345678, +254712345678, or 0712345678"
              value={phoneNumber}
              onChange={(e) => setPhoneNumber(e.target.value)}
              disabled={isLoading || paymentStatus === "success"}
              className="w-full"
            />
            <p className="text-xs text-muted-foreground mt-1">{initialPhoneNumber ? "Your account phone is prefilled in 254 format. Edit it if you want the STK prompt sent to another number." : "Use 2547…, +2547…, 07…, or 7…; we will normalize it before sending the prompt."}</p>
          </div>

          {statusMessage && (
            <div
              className={`p-3 rounded-lg flex items-start gap-2 ${
                paymentStatus === "success"
                  ? "bg-green-50 dark:bg-green-950/40 border border-green-200 dark:border-green-800"
                  : paymentStatus === "error"
                    ? "bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800"
                    : "bg-brand-surface border border-border"
              }`}
            >
              {paymentStatus === "success" ? (
                <CheckCircle2 className="w-5 h-5 text-green-600 mt-0.5 flex-shrink-0" />
              ) : paymentStatus === "error" ? (
                <AlertCircle className="w-5 h-5 text-red-600 mt-0.5 flex-shrink-0" />
              ) : (
                <Loader2 className="w-5 h-5 text-brand-orange mt-0.5 flex-shrink-0 animate-spin" />
              )}
              <p
                className={`text-sm ${
                  paymentStatus === "success"
                    ? "text-green-800 dark:text-green-200"
                    : paymentStatus === "error"
                      ? "text-red-800 dark:text-red-200"
                      : "text-foreground"
                }`}
              >
                {statusMessage}
              </p>
            </div>
          )}

          {paymentStatus === "processing" && (
            <div className="p-3 bg-secondary border border-border rounded-lg space-y-3">
              <p className="text-sm font-medium text-foreground mb-2">What to do next:</p>
              <ol className="text-sm text-muted-foreground space-y-1 list-decimal list-inside">
                <li>Watch for the M-Pesa prompt on your phone (Safaricom sometimes delivers it slowly when the network is busy)</li>
                <li>Enter your M-Pesa PIN</li>
                <li>This page pauses briefly so the prompt can appear, then checks payment status every few seconds</li>
              </ol>
              <Button type="button" variant="outline" size="sm" className="w-full" onClick={checkPaymentNow}>
                I&apos;ve paid — check status now
              </Button>
            </div>
          )}

          <Button
            type="submit"
            disabled={isLoading || paymentStatus === "success" || paymentStatus === "processing"}
            className="w-full"
            variant="cta"
          >
            {isLoading ? (
              <>
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                Processing...
              </>
            ) : paymentStatus === "success" ? (
              <>
                <CheckCircle2 className="w-4 h-4 mr-2" />
                Payment Complete
              </>
            ) : paymentStatus === "processing" ? (
              <>
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                Waiting for payment…
              </>
            ) : (
              <>
                <Phone className="w-4 h-4 mr-2" />
                Pay KES {amount.toLocaleString()}
              </>
            )}
          </Button>

          <p className="text-xs text-muted-foreground text-center">Secure payment powered by M-Pesa.</p>
        </form>
      </CardContent>
    </Card>
  );
}
