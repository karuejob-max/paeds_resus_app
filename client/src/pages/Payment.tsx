import { useState, useEffect, useMemo, useRef } from "react";
import { useLocation } from "wouter";
import { useScrollToTop } from "@/hooks/useScrollToTop";
import { useSearch } from "wouter";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MpesaPaymentForm } from "@/components/MpesaPaymentForm";
import { useLivePrices } from "@/hooks/useLivePrices";
import { CheckCircle2, Clock, AlertCircle, CreditCard, Smartphone, Building2 } from "lucide-react";
import { getIndividualCoursesByTrack, individualCourses } from "@/const/pricing";
import { AhaCourseDurationLines } from "@/components/AhaCourseDurationLines";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { isAhaProgramSlug, type AhaProgramType } from "@/lib/providerCourseRoutes";
import { toast } from "sonner";
import { useProviderConversionAnalytics } from "@/hooks/useProviderConversionAnalytics";
import { getProviderCourseDestination } from "@/lib/providerCourseRoutes";
import { buildPaymentSuccessUrl } from "@shared/payment-success";
import { LegalExternalLink } from "@/components/LegalExternalLink";

export default function Payment() {
  useScrollToTop();
  const { user } = useAuth();
  const searchString = useSearch();
  const params = new URLSearchParams(searchString);
  const urlEnrollmentId = params.get("enrollmentId");
  const urlCourseId = params.get("courseId");
  const parsedEnroll = urlEnrollmentId ? parseInt(urlEnrollmentId, 10) : NaN;
  const enrollmentIdFromEnroll = Number.isFinite(parsedEnroll) ? parsedEnroll : undefined;

  const [selectedCourse, setSelectedCourse] = useState<string | null>(
    enrollmentIdFromEnroll !== undefined ? null : urlCourseId || null
  );
  const [, setLocation] = useLocation();
  const [paymentMethod, setPaymentMethod] = useState<"mpesa" | "bank" | "card">("mpesa");
  const [bankIntentSaved, setBankIntentSaved] = useState(false);
  // Someone who arrives having chosen a course sees that course and the payment box straight away.
  // The other courses stay one tap away instead of pushing the payment box off the screen.
  const [showAllCourses, setShowAllCourses] = useState(false);
  const { track } = useProviderConversionAnalytics("/payment");

  const {
    data: enrollmentRow,
    isLoading: enrollmentLoading,
    isFetched: enrollmentFetched,
    isError: enrollmentQueryError,
  } = trpc.enrollment.getById.useQuery(
    { enrollmentId: enrollmentIdFromEnroll! },
    { enabled: enrollmentIdFromEnroll !== undefined }
  );

  const { data: payCaps } = trpc.mpesa.getClientPaymentCapabilities.useQuery(undefined, {
    staleTime: 60_000,
  });

  const warmDarajaAuth = trpc.mpesa.warmDarajaAuth.useMutation();
  const paymentPageWarmOnce = useRef(false);
  useEffect(() => {
    if (!payCaps?.stkPushOffered || paymentPageWarmOnce.current) return;
    paymentPageWarmOnce.current = true;
    warmDarajaAuth.mutate();
  }, [payCaps?.stkPushOffered, warmDarajaAuth]);

  const [bankReference, setBankReference] = useState("");

  const recordBankPayment = trpc.enrollment.recordPayment.useMutation({
    onSuccess: () => {
      toast.success(
        "Payment details saved. Our team will verify your bank transfer—check your email and learner dashboard for updates."
      );
      setBankReference("");
      setBankIntentSaved(true);
    },
    onError: (e) => toast.error(e.message || "Could not record payment"),
  });

  const lockCourseSelection = enrollmentIdFromEnroll !== undefined;

  useEffect(() => {
    if (!payCaps) return;
    if (!payCaps.stkPushOffered && paymentMethod === "mpesa") {
      setPaymentMethod("bank");
    }
  }, [payCaps, paymentMethod]);

  useEffect(() => {
    if (enrollmentIdFromEnroll !== undefined) {
      if (!enrollmentRow) return;
      const p = enrollmentRow.programType;
      if (p === "fellowship") {
        setSelectedCourse(null);
      } else {
        setSelectedCourse(p);
      }
      return;
    }
    if (urlCourseId) setSelectedCourse(urlCourseId);
  }, [enrollmentIdFromEnroll, enrollmentRow, urlCourseId]);

  const urlCourseMismatch =
    enrollmentRow &&
    urlCourseId &&
    urlCourseId !== enrollmentRow.programType;

  const enrollmentMissing =
    enrollmentIdFromEnroll !== undefined && enrollmentFetched && !enrollmentLoading && !enrollmentRow;

  /** Only attach M-Pesa to an enrollment after the server confirms it belongs to this user. */
  const mpesaEnrollmentId =
    enrollmentIdFromEnroll !== undefined && enrollmentRow ? enrollmentIdFromEnroll : undefined;

  const courseIcons: Record<string, string> = {
    bls: "🏥",
    acls: "❤️",
    pals: "👶",
    instructor: "🎓",
  };
  const selectedTrack = individualCourses.find((c) => c.id === selectedCourse)?.providerTrack;
  const availableBaseCourses = getIndividualCoursesByTrack("aha_certification");
  const availableCourses =
    selectedTrack === "paeds_resus"
      ? [...availableBaseCourses, ...getIndividualCoursesByTrack("paeds_resus")]
      : availableBaseCourses;
  const { priceFor, bundle } = useLivePrices();
  const [bundleChosen, setBundleChosen] = useState(false);
  const courses = availableCourses.map((c) => ({
    id: c.id,
    name: c.name,
    description: c.description,
    price: priceFor(c.id, c.price).price,
    standardPrice: priceFor(c.id, c.price).standard,
    offerLabel: priceFor(c.id, c.price).offerLabel,
    duration: c.duration ?? "",
    icon: courseIcons[c.id] ?? "📋",
  }));
  const baseSelectedCourse = courses.find((c) => c.id === selectedCourse);
  // The BLS + ACLS combo is offered only while an admin combo offer is running, and never on a locked enrolment.
  const bundleAvailable = Boolean(bundle) && !lockCourseSelection && (selectedCourse === "bls" || selectedCourse === "acls");
  const bundleActive = bundleAvailable && bundleChosen && Boolean(bundle);
  const selectedCourseData = bundleActive && bundle && baseSelectedCourse
    ? { ...baseSelectedCourse, id: "bls", name: "BLS + ACLS combo", description: "Both courses, paid once. ACLS opens after your BLS cognitive modules.", price: bundle.priceKes, standardPrice: bundle.separatePriceKes, offerLabel: bundle.label ?? "Combo offer" }
    : baseSelectedCourse;
  const selectedProgramType = enrollmentRow?.programType ?? selectedCourse ?? null;
  const isPaedsResusPayment = selectedProgramType === "instructor";
  const paymentPageTitle = lockCourseSelection
    ? "Complete your payment"
    : isPaedsResusPayment
      ? "Pay for Paeds Resus training"
      : "Pay for AHA certification";
  const paymentPageSubtitle = lockCourseSelection
    ? "This payment is locked to your existing enrollment."
    : isPaedsResusPayment
      ? "Complete payment for your Paeds Resus instructor pathway enrollment."
      : "Pay for your AHA course in full before access is granted.";
  const courseSelectTitle = lockCourseSelection
    ? "Enrollment details"
    : isPaedsResusPayment
      ? "Select Paeds Resus training"
      : "Select an AHA Direct course";

  const collapsed = !lockCourseSelection && Boolean(selectedCourseData) && !showAllCourses;
  // With the combo chosen, the combo card is the selection, so the single-course card is hidden rather than duplicated.
  const visibleCourses = bundleActive && !showAllCourses ? [] : lockCourseSelection || collapsed ? (selectedCourseData ? [selectedCourseData] : []) : courses;

  useEffect(() => {
    if (!selectedCourseData) return;
    track("provider_conversion", "payment_course_selected", {
      courseId: selectedCourseData.id,
      amountCents: selectedCourseData.price,
      enrollmentId: enrollmentIdFromEnroll ?? null,
    });
  }, [selectedCourseData?.id, selectedCourseData?.price, enrollmentIdFromEnroll, track]);

  useEffect(() => {
    if (!selectedCourseData) return;
    track("provider_conversion", "payment_method_selected", {
      paymentMethod,
      courseId: selectedCourseData.id,
      amountCents: selectedCourseData.price,
    });
  }, [paymentMethod, selectedCourseData?.id, selectedCourseData?.price, track]);

  const mpesaSelectable = payCaps?.stkPushOffered ?? true;

  useEffect(() => { if (bundleActive && paymentMethod !== "mpesa") setPaymentMethod("mpesa"); }, [bundleActive, paymentMethod]);

  const paymentMethods = useMemo(
    () => [
      {
        id: "mpesa" as const,
        name: "M-Pesa",
        description: mpesaSelectable
          ? "Fastest option - confirmation usually in seconds"
          : "Unavailable — use bank transfer or contact support",
        icon: Smartphone,
        available: mpesaSelectable,
      },
      {
        id: "bank" as const,
        name: "Bank Transfer",
        description: bundleActive ? "Not available for the combo. Use M-Pesa." : "Manual confirmation after transfer review",
        icon: Building2,
        available: !bundleActive,
      },
      {
        id: "card" as const,
        name: "Card Payment",
        description: "Visa, Mastercard, American Express",
        icon: CreditCard,
        available: false,
      },
    ],
    [mpesaSelectable, bundleActive]
  );

  const canSubmitBankIntent = Boolean(
    enrollmentIdFromEnroll &&
      enrollmentRow &&
      selectedCourseData &&
      !recordBankPayment.isPending
  );

  const copyBankInstructions = () => {
    if (!selectedCourseData) return;
    const lines = [
      "Paeds Resus — bank transfer",
      "Bank: Equity Bank Kenya",
      "Account name: Paeds Resus",
      "Account number: 1150286006733",
      `Amount (KES): ${selectedCourseData.price.toLocaleString()}`,
      enrollmentIdFromEnroll
        ? `Reference: include enrollment #${enrollmentIdFromEnroll} in the transfer narration`
        : "Reference: use your full name + course",
      "",
      "After paying, use the button on the site to register your transfer and send proof to payments@paedsresus.com",
    ];
    void navigator.clipboard.writeText(lines.join("\n")).then(
      () => toast.success("Bank details copied"),
      () => toast.error("Could not copy — select and copy manually")
    );
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-brand-surface to-background">
      {/* Header */}
      <section className="bg-gradient-to-r from-[var(--brand-teal)] to-[#143333] text-primary-foreground py-12 px-4">
        <div className="max-w-6xl mx-auto">
          <h1 className="text-4xl font-bold mb-4 tracking-tight">
            {paymentPageTitle}
          </h1>
          <p className="text-xl text-white/90">
            {paymentPageSubtitle}
          </p>
          <p className="text-sm text-white/80 mt-3">
            M-Pesa is the fastest path. Most confirmations arrive within seconds after STK approval.
          </p>
        </div>
      </section>

      <div className="max-w-6xl mx-auto px-4 py-12 space-y-6">
        {enrollmentIdFromEnroll !== undefined && enrollmentLoading && (
          <Alert>
            <Clock className="h-4 w-4" />
            <AlertTitle>Loading your payment details</AlertTitle>
            <AlertDescription>Confirming the linked enrollment before payment.</AlertDescription>
          </Alert>
        )}
        {enrollmentQueryError && (
          <Alert variant="destructive">
            <AlertCircle className="h-4 w-4" />
            <AlertTitle>Could not verify enrollment</AlertTitle>
            <AlertDescription>Try again or start from Enroll to get a fresh payment link.</AlertDescription>
          </Alert>
        )}
        {enrollmentMissing && (
          <Alert variant="destructive">
            <AlertCircle className="h-4 w-4" />
            <AlertTitle>Enrollment not found</AlertTitle>
            <AlertDescription>
              This link may be invalid or belong to another account. Go to Enroll to create a new enrollment.
            </AlertDescription>
            <div className="mt-3">
              <Button size="sm" variant="secondary" onClick={() => setLocation("/enroll")}>
                Go to Enroll
              </Button>
            </div>
          </Alert>
        )}
        {lockCourseSelection && enrollmentRow && (
          <Alert className="border-primary/30 bg-muted/50">
            <CheckCircle2 className="h-4 w-4 text-primary" />
            <AlertTitle className="text-foreground">This payment is locked to your enrollment</AlertTitle>
            <AlertDescription className="text-foreground/90">
              Course selection is locked so your payment is applied to the correct enrollment.
            </AlertDescription>
          </Alert>
        )}
        {urlCourseMismatch && enrollmentRow && (
          <Alert>
            <AlertCircle className="h-4 w-4" />
            <AlertTitle>Course adjusted</AlertTitle>
            <AlertDescription>
              The selected course was aligned with your locked enrollment.
            </AlertDescription>
          </Alert>
        )}
        {enrollmentRow?.programType === "fellowship" && (
          <Alert variant="destructive">
            <AlertCircle className="h-4 w-4" />
            <AlertTitle>Use Fellowship checkout</AlertTitle>
            <AlertDescription>
              Fellowship micro-course payments are handled inside the Fellowship journey. Please return to the Fellowship page and retry checkout there.
            </AlertDescription>
            <div className="mt-3">
              <Button size="sm" variant="secondary" onClick={() => setLocation("/fellowship")}>
                Open Fellowship
              </Button>
            </div>
          </Alert>
        )}
        {payCaps?.userMessage && (
          <Alert className="border-amber-300 bg-amber-50 shadow-sm dark:border-amber-800 dark:bg-amber-950/60 [&_[data-slot=alert-title]]:text-amber-950 [&_[data-slot=alert-description]]:text-amber-950 dark:[&_[data-slot=alert-title]]:text-amber-100 dark:[&_[data-slot=alert-description]]:text-amber-100">
            <AlertCircle className="h-4 w-4 text-amber-800" />
            <AlertTitle className="text-amber-950">Payments notice</AlertTitle>
            <AlertDescription className="text-amber-900">{payCaps.userMessage}</AlertDescription>
          </Alert>
        )}

        <div className="grid md:grid-cols-3 gap-8">
          {/* Course Selection */}
          <div className="md:col-span-2">
            <h2 className="text-2xl font-bold text-foreground mb-6">
              {courseSelectTitle}
            </h2>
            <div className="space-y-3">
              {visibleCourses.map((course) => (
                <Card
                  key={course.id}
                  className={`transition-all ${
                    lockCourseSelection ? "cursor-default" : "cursor-pointer hover:shadow-lg"
                  } ${
                    selectedCourse === course.id
                      ? "ring-2 ring-primary bg-muted/60"
                      : ""
                  }`}
                  onClick={() => {
                    if (lockCourseSelection) return;
                    setSelectedCourse(course.id);
                    setBundleChosen(false);
                    setShowAllCourses(false);
                  }}
                >
                  <CardContent className="pt-6">
                    <div className="flex items-start justify-between">
                      <div className="flex-1">
                        <div className="flex items-center gap-3 mb-2">
                          <span className="text-3xl">{course.icon}</span>
                          <div>
                            <h3 className="font-bold text-card-foreground">{course.name}</h3>
                            <p className="text-sm text-muted-foreground">{course.description}</p>
                          </div>
                        </div>
                      </div>
                      <div className="text-right">
                        <p className="text-2xl font-bold text-brand-orange tabular-nums">
                          KES {course.price.toLocaleString()}
                        </p>
                        {isAhaProgramSlug(course.id) ? (
                          <AhaCourseDurationLines
                            programType={course.id as AhaProgramType}
                            className="text-right text-xs mt-1 max-w-[11rem] ml-auto"
                          />
                        ) : (
                          <p className="text-sm text-muted-foreground">{course.duration}</p>
                        )}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))}
              {bundleAvailable && bundle ? (
                <Card className={`cursor-pointer transition-all ${bundleActive ? "ring-2 ring-primary bg-muted/60" : "hover:shadow-lg"}`} onClick={() => setBundleChosen(chosen => !chosen)}>
                  <CardContent className="pt-6">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <Badge className="mb-2">{bundle.label ?? "Combo offer"}</Badge>
                        <h3 className="font-bold text-card-foreground">BLS + ACLS together</h3>
                        <p className="text-sm text-muted-foreground">Pay once for both. Start BLS now; ACLS opens when your BLS cognitive modules are done.</p>
                        <p className="mt-1 text-xs text-muted-foreground">{bundleActive ? "Selected. Tap again to pay for one course only." : "Tap to choose the combo."}{bundle.endsAt ? ` Offer ends ${new Date(bundle.endsAt).toLocaleDateString("en-KE", { timeZone: "Africa/Nairobi" })}.` : ""}</p>
                      </div>
                      <div className="text-right">
                        <p className="text-2xl font-bold text-brand-orange tabular-nums">KES {bundle.priceKes.toLocaleString()}</p>
                        {bundle.separatePriceKes > bundle.priceKes ? <p className="text-xs text-muted-foreground">Save KES {(bundle.separatePriceKes - bundle.priceKes).toLocaleString()} <span className="line-through">KES {bundle.separatePriceKes.toLocaleString()}</span></p> : null}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ) : null}
              {!lockCourseSelection && selectedCourseData && courses.length > 1 ? (
                <Button type="button" variant="ghost" size="sm" className="text-primary" onClick={() => setShowAllCourses(open => !open)}>
                  {bundleActive && !showAllCourses ? "Pay for a single course instead" : collapsed ? `Pay for a different course (${courses.length - 1} more)` : "Show only my selected course"}
                </Button>
              ) : null}
            </div>
          </div>

          {/* Payment Summary & Method */}
          <div className="space-y-6">
            {/* Summary */}
            <Card>
              <CardHeader>
                <CardTitle>Payment Summary</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {selectedCourseData ? (
                  <>
                    <div>
                      <p className="text-sm text-muted-foreground">Course</p>
                      <p className="font-bold text-foreground">{selectedCourseData.name}</p>
                    </div>
                    <div className="border-t border-border pt-4">
                      <p className="text-sm text-muted-foreground">Total Amount</p>
                      <p className="text-3xl font-bold text-brand-orange tabular-nums">
                        KES {selectedCourseData.price.toLocaleString()}
                      </p>
                      {selectedCourseData.offerLabel ? (
                        <p className="mt-1 text-sm font-medium text-emerald-700">
                          {selectedCourseData.offerLabel}{selectedCourseData.standardPrice > selectedCourseData.price ? <> · was <span className="line-through">KES {selectedCourseData.standardPrice.toLocaleString()}</span></> : null}
                        </p>
                      ) : null}
                    </div>
                  </>
                ) : (
                  <p className="text-center text-muted-foreground py-8">Select a course to continue</p>
                )}
              </CardContent>
            </Card>

            {/* Payment Method Selection */}
            {selectedCourseData && (
              <>
                <Card>
                  <CardHeader>
                    <CardTitle className="text-lg">Payment Method</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {paymentMethods.map((method) => {
                      const Icon = method.icon;
                      return (
                        <button
                          key={method.id}
                          type="button"
                          onClick={() => method.available && setPaymentMethod(method.id)}
                          disabled={!method.available}
                          className={`w-full p-3 rounded-lg border-2 transition-all text-left ${
                            paymentMethod === method.id
                              ? "border-primary bg-muted/70"
                              : method.available
                                ? "border-border hover:border-primary/50"
                                : "border-border bg-muted/30 opacity-50 cursor-not-allowed"
                          }`}
                        >
                          <div className="flex items-center gap-3">
                            <Icon className="w-5 h-5 text-foreground" />
                            <div>
                              <p className="font-semibold text-foreground">{method.name}</p>
                              <p className="text-xs text-muted-foreground">{method.description}</p>
                            </div>
                            {!method.available && (
                              <Badge className="ml-auto" variant="secondary">
                                {method.id === "mpesa" ? "Unavailable" : "Coming Soon"}
                              </Badge>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </CardContent>
                </Card>

                {/* Payment Form */}
                {paymentMethod === "mpesa" &&
                  !enrollmentQueryError &&
                  (enrollmentIdFromEnroll === undefined || enrollmentRow) &&
                  !enrollmentMissing && (
                  <>
                  <p className="text-xs text-muted-foreground mb-3 rounded-md border border-border p-3">
                    M-Pesa STK push charges your Safaricom line per Safaricom terms. Amounts shown are in KES. By
                    proceeding you agree to our{" "}
                    <LegalExternalLink href="/terms#payments" className="text-primary underline">
                      payment and refund policy
                    </LegalExternalLink>
                    . Paeds Resus Limited processes payment metadata for reconciliation only.
                  </p>
                  <MpesaPaymentForm
                    initialPhoneNumber={(user as { phone?: string | null } | null | undefined)?.phone ?? ""}
                    courseId={selectedCourseData.id}
                    courseName={selectedCourseData.name}
                    amount={selectedCourseData.price}
                    enrollmentId={bundleActive ? undefined : mpesaEnrollmentId}
                    bundleCode={bundleActive ? "bls_acls" : undefined}
                    onPaymentComplete={() => {
                      if (bundleActive) {
                        toast.success("Combo paid. Start with BLS; ACLS opens after your BLS cognitive modules.");
                        setLocation("/aha-courses");
                        return;
                      }
                      if (mpesaEnrollmentId == null) return;
                      setLocation(
                        buildPaymentSuccessUrl({
                          enrollmentId: mpesaEnrollmentId,
                          courseId: selectedCourseData.id,
                          programType: selectedProgramType ?? selectedCourseData.id,
                        })
                      );
                    }}
                    onPaymentError={(message) => {
                      if (/payments server|Failed to fetch|network/i.test(message)) {
                        toast.error("M-Pesa could not connect. Please try again, or contact Paeds Resus support if the problem continues.");
                      }
                    }}
                  />
                  </>
                )}

                {paymentMethod === "bank" && (
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-lg">Bank Transfer Details</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      <div className="p-4 bg-slate-50 rounded-lg space-y-3">
                        <div>
                          <p className="text-sm text-slate-600">Account Name</p>
                          <p className="font-bold text-slate-900">Paeds Resus</p>
                        </div>
                        <div>
                          <p className="text-sm text-slate-600">Account Number</p>
                          <p className="font-bold text-slate-900">1150286006733</p>
                        </div>
                        <div>
                          <p className="text-sm text-slate-600">Bank</p>
                          <p className="font-bold text-slate-900">Equity Bank Kenya</p>
                        </div>
                        <div>
                          <p className="text-sm text-slate-600">Amount to Transfer</p>
                          <p className="font-bold text-blue-600 text-lg">
                            KES {selectedCourseData.price.toLocaleString()}
                          </p>
                        </div>
                      </div>
                      <Button className="w-full" variant="outline" onClick={copyBankInstructions}>
                        Copy Details
                      </Button>
                      {enrollmentIdFromEnroll && enrollmentRow && (
                        <div className="space-y-2">
                          <Label htmlFor="bank-reference">Transfer reference (optional)</Label>
                          <Input
                            id="bank-reference"
                            value={bankReference}
                            onChange={(e) => setBankReference(e.target.value)}
                            placeholder="e.g. MPE123ABC or bank receipt number"
                          />
                          <Button
                            className="w-full"
                            disabled={!canSubmitBankIntent}
                            onClick={() => {
                              if (!selectedCourseData || !enrollmentIdFromEnroll) return;
                              recordBankPayment.mutate({
                                enrollmentId: enrollmentIdFromEnroll,
                                amount: selectedCourseData.price,
                                paymentMethod: "bank_transfer",
                                transactionId: bankReference.trim() || undefined,
                              });
                            }}
                          >
                            {recordBankPayment.isPending ? "Saving..." : "I Have Paid by Bank Transfer"}
                          </Button>
                          {bankIntentSaved && (
                            <Button
                              className="w-full"
                              variant="secondary"
                              onClick={() => {
                                if (!selectedCourseData) return;
                                setLocation(
                                  getProviderCourseDestination(selectedCourseData.id, enrollmentIdFromEnroll)
                                );
                              }}
                            >
                              Continue to learning dashboard
                            </Button>
                          )}
                        </div>
                      )}
                      <p className="text-xs text-slate-500">
                        After transfer, send proof of payment to payments@paedsresus.com
                      </p>
                    </CardContent>
                  </Card>
                )}
              </>
            )}
          </div>
        </div>

        <Alert className="mt-10 border-primary/30 bg-primary/5">
          <Clock className="h-4 w-4 text-primary" />
          <AlertTitle>Need a faster checkout?</AlertTitle>
          <AlertDescription>
            Use M-Pesa for the quickest confirmation. If you already paid and do not see an update, use the retry/check
            action in the payment status panel before switching methods.
          </AlertDescription>
        </Alert>
      </div>
    </div>
  );
}
