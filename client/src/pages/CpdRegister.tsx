import { formatNckDateTime } from "@shared/cpd-nck-form";
import { useState, useEffect } from "react";
import { useAuth } from "@/hooks/useAuth";
import { useParams } from "wouter";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  SelectGroup,
  SelectLabel,
  SelectSeparator,
} from "@/components/ui/select";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { useToast } from "@/hooks/use-toast";
import { Loader2, CheckCircle, CalendarClock, AlertCircle } from "lucide-react";
import { DepartmentSelectors } from "@/components/DepartmentSelectors";
import CadreProgressiveSelector from "@/components/CadreProgressiveSelector";
import { checkNameParts, composeFullName, splitFullName, type NameParts } from "@shared/person-name";
import NameFields from "@/components/NameFields";
import { ALL_STANDARD_SPECIALTIES } from "@/lib/cadre-taxonomy";

const registrationSchema = z
  .object({
    fullName: z.string().min(2, "Please enter your full name"),
    email: z.string().email("Enter a valid email address"),
    phone: z.string().min(5, "Enter a valid phone number"),
    cadre: z.string().min(1, "Select your professional cadre"),
    cadreOther: z.string().optional(),
    subSpecialty: z.string().optional(),
    department: z.string().min(1, "Department is required"),
    facilityDepartmentId: z.number().int().positive().nullable().optional(),
    facilityRelationship: z.enum(["permanent_facility", "locum_outreach"]),
  })
  .refine(
    (data) => {
      const requiresOther = ["Other Staff", "Other Intern", "Other Student"].includes(data.cadre);
      if (requiresOther && !data.cadreOther?.trim()) return false;
      if (data.subSpecialty === "Other" && !data.cadreOther?.trim()) return false;
      return true;
    },
    {
      message: "Please specify details",
      path: ["cadreOther"],
    }
  )
  .refine(
    (data) => {
      const hasSubspecialty = [
        "Consultant Physician",
        "MSN",
        "HND",
        "Consultant Physician Student",
        "MSN Student",
        "HND Student",
        "RCO HND",
      ].includes(data.cadre);
      if (hasSubspecialty && !data.subSpecialty?.trim()) return false;
      return true;
    },
    {
      message: "Highest qualification subspecialty is required",
      path: ["subSpecialty"],
    }
  );

type RegistrationValues = z.infer<typeof registrationSchema>;

type CpdRegistrationQuiz = {
  id: number;
  passingScore: number;
  isRequired: boolean;
  questions: Array<{
    id: number;
    question: string;
    questionType: "multiple_choice" | "true_false";
    options: string[];
  }>;
  bestAttempt: { score: number; passed: boolean } | null;
};

function CpdQuizStep({
  quiz,
  attendeeId,
  onPassed,
}: {
  quiz: CpdRegistrationQuiz;
  attendeeId: number;
  onPassed: () => void;
}) {
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [result, setResult] = useState<{ score: number; passed: boolean } | null>(null);
  const submitQuiz = trpc.cpd.submitQuizAttempt.useMutation({
    onSuccess: response => {
      setResult({ score: response.score, passed: response.passed });
      if (response.passed) onPassed();
    },
  });
  const answeredAll = quiz.questions.every(question => answers[String(question.id)]);

  if (result?.passed) {
    return (
      <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-left text-sm text-emerald-900">
        <p className="font-semibold">Quiz passed — {result.score}%</p>
        <p className="mt-1 text-xs">Your attendance is verified automatically while the session is running. Check in below if prompted.</p>
      </div>
    );
  }

  return (
    <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50/60 p-4 text-left">
      <p className="font-semibold text-amber-950">Required session quiz</p>
      <p className="mt-1 text-xs leading-relaxed text-amber-900/80">
        Pass with at least {quiz.passingScore}% before attendance can be verified and CPD points can count. You may retry if you do not pass.
      </p>
      {result && !result.passed ? (
        <p className="mt-2 rounded-md bg-red-50 px-3 py-2 text-xs text-red-800">Attempt score: {result.score}%. Please review and try again.</p>
      ) : null}
      <div className="mt-4 space-y-4">
        {quiz.questions.map((question, index) => (
          <div key={question.id} className="rounded-md border bg-background p-3">
            <p className="text-sm font-medium">{index + 1}. {question.question}</p>
            <RadioGroup
              value={answers[String(question.id)] ?? ""}
              onValueChange={value => setAnswers(current => ({ ...current, [String(question.id)]: value }))}
              className="mt-2 space-y-2"
            >
              {question.options.map(option => (
                <label key={option} className="flex cursor-pointer items-center gap-2 text-sm">
                  <RadioGroupItem value={option} />
                  <span>{option}</span>
                </label>
              ))}
            </RadioGroup>
          </div>
        ))}
      </div>
      <Button
        type="button"
        className="mt-4 w-full"
        disabled={!answeredAll || submitQuiz.isPending}
        onClick={() => submitQuiz.mutate({ attendeeId, cpdEventQuizId: quiz.id, answers })}
      >
        {submitQuiz.isPending ? "Scoring quiz…" : result ? "Retry quiz" : "Submit quiz"}
      </Button>
      {submitQuiz.error ? <p className="mt-2 text-xs text-red-700">{submitQuiz.error.message}</p> : null}
    </div>
  );
}

export default function CpdRegister() {
  const params = useParams();
  const institutionId = Number(params.institutionId);
  const requestedEventId = typeof window !== "undefined"
    ? Number(new URLSearchParams(window.location.search).get("eventId") || 0) || undefined
    : undefined;
  const { toast } = useToast();
  const [submitted, setSubmitted] = useState(false);
  const [checkedIn, setCheckedIn] = useState(false);
  const [quizPassed, setQuizPassed] = useState(false);
  const { user, loading: authLoading, sessionSettled } = useAuth();

  const currentEventQuery = trpc.cpd.currentEvent.useQuery(
    { institutionId, eventId: requestedEventId },
    { enabled: Number.isInteger(institutionId) && institutionId > 0 }
  );
  const myMembershipsQuery = trpc.institution.getMyMemberships.useQuery();

  const submitMutation = trpc.cpd.submitRegistration.useMutation();
  const checkInMutation = trpc.cpd.checkInSelf.useMutation({
    onSuccess: response => {
      setCheckedIn(true);
      toast({
        title: response.attendanceStatus === "attendance_verified" ? "Attendance verified" : "Check-in recorded",
        description: response.attendanceStatus === "attendance_verified"
          ? "You attended this session. Your certificate and any NCK code will appear in My CPD."
          : "Your CPD coordinator will confirm your attendance.",
      });
    },
    onError: error => {
      toast({
        title: "Check-in failed",
        description: error.message,
        variant: "destructive",
      });
    },
  });
  const utils = trpc.useUtils();
  const updateProfileMutation = trpc.auth.updateMyProfile.useMutation({
    onSuccess: async () => {
      toast({
        title: "Profile updated",
        description: "Your professional cadre has been updated in your profile settings.",
      });
      await utils.auth.me.invalidate();
    },
    onError: (err) => {
      toast({
        title: "Profile update failed",
        description: err.message,
        variant: "destructive",
      });
    }
  });

  const nameStatus = trpc.personName.status.useQuery(undefined, { retry: false });
  const [onlyTwoNames, setOnlyTwoNames] = useState(false);
  const [nameParts, setNameParts] = useState<NameParts>({ first: "", second: "", surname: "" });
  useEffect(() => { if (nameStatus.data?.onlyTwoNames) setOnlyTwoNames(true); }, [nameStatus.data?.onlyTwoNames]);
  const form = useForm<RegistrationValues>({
    resolver: zodResolver(registrationSchema),
    defaultValues: {
      fullName: "",
      email: "",
      phone: "",
      cadre: "",
      cadreOther: "",
      subSpecialty: "",
      department: "",
      facilityDepartmentId: null,
      facilityRelationship: "permanent_facility",
    },
  });

  useEffect(() => {
    if (user) {
      const uCadre = (user as any).cadre ?? "";
      const uCadreOther = (user as any).cadreOther ?? "";

      const isStandardSub = ALL_STANDARD_SPECIALTIES.includes(uCadreOther);
      const prefillDept = currentEventQuery.data?.userDepartment || "";
      const prefillDepartmentId = currentEventQuery.data?.userFacilityDepartmentId ?? null;

      setNameParts(splitFullName(user.name));
      form.reset({
        fullName: user.name || "",
        email: user.email || "",
        phone: user.phone || "",
        cadre: uCadre,
        cadreOther: (uCadreOther && !isStandardSub) ? uCadreOther : "",
        subSpecialty: isStandardSub ? uCadreOther : "",
        department: prefillDept,
        facilityDepartmentId: prefillDepartmentId,
        facilityRelationship: myMembershipsQuery.data?.some(
          (membership) => membership.membershipStatus === "active" && membership.institutionalAccountId !== institutionId,
        ) ? "locum_outreach" : "permanent_facility",
      });
    }
  }, [user, form, institutionId, myMembershipsQuery.data, currentEventQuery.data?.userDepartment, currentEventQuery.data?.userFacilityDepartmentId]);

  const cadre = form.watch("cadre");
  const cadreOther = form.watch("cadreOther");
  const subSpecialty = form.watch("subSpecialty");

  const onSubmit = async (values: RegistrationValues) => {
    try {
      const requiresOther = ["Other Staff", "Other Intern", "Other Student"].includes(values.cadre);
      const hasSubspecialty = [
        "Consultant Physician",
        "MSN",
        "HND",
        "Consultant Physician Student",
        "MSN Student",
        "HND Student",
        "RCO HND",
      ].includes(values.cadre);

      let finalCadreOther = undefined;
      if (requiresOther) {
        finalCadreOther = values.cadreOther;
      } else if (hasSubspecialty) {
        finalCadreOther = values.subSpecialty === "Other" ? values.cadreOther : values.subSpecialty;
      }

      const nameCheck = checkNameParts(nameParts, { onlyTwoNames });
      if (!nameCheck.ok) { form.setError("fullName", { message: nameCheck.message }); return; }
      await submitMutation.mutateAsync({
        institutionId,
        eventId: requestedEventId,
        fullName: nameCheck.name,
        onlyTwoNames,
        email: values.email,
        phone: values.phone,
        cadre: values.cadre,
        cadreOther: finalCadreOther,
        department: values.department,
        facilityDepartmentId: values.facilityDepartmentId ?? null,
        facilityRelationship: values.facilityRelationship,
      });
      setCheckedIn(false);
      setSubmitted(true);
      form.reset();
    } catch (error) {
      toast({
        title: "Registration failed",
        description: (error as Error).message || "Please try again.",
        variant: "destructive",
      });
    }
  };

  if (!Number.isInteger(institutionId) || institutionId <= 0) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <h1 className="text-xl font-semibold">Invalid registration link</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          This CPD registration link is not valid. Please scan the QR code provided by your
          institution.
        </p>
      </div>
    );
  }

  if (authLoading || !sessionSettled) {
    return (
      <div className="flex items-center justify-center py-24">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-md px-4 py-16">
        <Card className="border-amber-100 bg-amber-50/10">
          <CardHeader className="text-center">
            <CardTitle className="text-lg text-slate-800 font-bold">Authentication Required</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-center">
            <p className="text-sm text-slate-600">
              To prevent proxy registration, you must be signed in to your Paeds Resus
              account on this device to check-in for the CPD event.
            </p>
            <Button
              className="w-full mt-2"
              onClick={() => {
                window.location.href = `/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`;
              }}
            >
              Sign In to Register
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const event = currentEventQuery.data?.event ?? null;
  const institutionBranding = currentEventQuery.data?.institutionBranding;
  const institutionDisplayName = event?.institutionName ?? institutionBranding?.name ?? null;
  const existingAttendee = currentEventQuery.data?.myAttendee ?? null;
  const eventQuiz = (currentEventQuery.data?.quiz ?? null) as CpdRegistrationQuiz | null;
  const requiredQuiz = eventQuiz?.isRequired && eventQuiz.questions.length > 0 ? eventQuiz : null;
  const hasPassedQuiz = !requiredQuiz || quizPassed || Boolean(requiredQuiz.bestAttempt?.passed);

  return (
    <div className="mx-auto max-w-md px-4 py-8">
      <Card className="border-slate-100 shadow-sm" style={institutionBranding?.accent ? { borderTopColor: institutionBranding.accent, borderTopWidth: 4 } : undefined}>
        <CardHeader className="text-center pb-2" style={institutionBranding?.accent ? { backgroundColor: `${institutionBranding.accent}0d` } : undefined}>
          {institutionBranding?.logoDataUrl ? (
            <img src={institutionBranding.logoDataUrl} alt={`${institutionDisplayName ?? "Institution"} logo`} className="mx-auto mb-3 max-h-16 max-w-[220px] object-contain" />
          ) : null}
          {institutionDisplayName ? (
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">
              {institutionDisplayName}
            </p>
          ) : null}
          <CardTitle className="text-xl" style={institutionBranding?.accent ? { color: institutionBranding.accent } : undefined}>Continuous Professional Development (CPD)</CardTitle>
          <p className="text-sm text-muted-foreground">Attendance Registration</p>
        </CardHeader>
        <CardContent>
          {currentEventQuery.isLoading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          ) : submitted ? (
            <div className="flex flex-col items-center justify-center py-10 text-center">
              <CheckCircle className="mb-4 h-12 w-12 text-green-500" />
              <p className="text-lg font-semibold">
                {submitMutation.data?.attendanceStatus === "attendance_verified" ? "You're in — attendance verified" : "You're registered!"}
              </p>
              <p className="mt-2 text-sm text-muted-foreground">
                {submitMutation.data?.attendanceStatus === "attendance_verified"
                  ? "Your attendance was recorded while the session is running. Your certificate and any NCK code will appear in My CPD."
                  : requiredQuiz
                    ? "Pass the short quiz below to have your attendance verified."
                    : "Your registration is recorded. Attendance is verified automatically when you register during the session on its day; otherwise your CPD coordinator will confirm it."}
              </p>
              {submitMutation.data?.attendeeId && submitMutation.data?.eventId ? (
                !hasPassedQuiz && requiredQuiz ? (
                  <CpdQuizStep
                    quiz={requiredQuiz}
                    attendeeId={submitMutation.data.attendeeId}
                    onPassed={() => setQuizPassed(true)}
                  />
                ) : checkedIn ? (
                  <p className="mt-4 rounded-md bg-blue-50 px-3 py-2 text-xs leading-relaxed text-blue-800">
                    Check-in recorded. Your coordinator must verify attendance before CPD points or a certificate are issued.
                  </p>
                ) : (
                  <Button
                    className="mt-4 w-full"
                    onClick={() => checkInMutation.mutate({
                      attendeeId: submitMutation.data.attendeeId,
                      eventId: submitMutation.data.eventId,
                    })}
                    disabled={checkInMutation.isPending}
                  >
                    {checkInMutation.isPending ? "Checking in…" : "Check in for this event"}
                  </Button>
                )
              ) : null}
              {submitMutation.data?.facilityLinkStatus === "linked" && submitMutation.data?.facilityRelationship !== "locum_outreach" ? (
                <p className="mt-3 rounded-md bg-emerald-50 px-3 py-2 text-xs leading-relaxed text-emerald-800">
                  This hospital is now linked to your account as general staff. It is recorded as your primary facility; any IERS duty still requires a separate institutional assignment and your explicit acceptance.
                </p>
              ) : submitMutation.data?.facilityRelationship === "locum_outreach" && submitMutation.data?.facilityLinkStatus === "linked" ? (
                <p className="mt-3 rounded-md bg-blue-50 px-3 py-2 text-xs leading-relaxed text-blue-800">
                  This hospital is now linked to your account as a locum/outreach facility. Your primary facility was not changed, but this facility is included in your facility history; any IERS duty still requires a separate institutional assignment and your explicit acceptance.
                </p>
              ) : submitMutation.data?.facilityLinkStatus === "request_pending" ? (
                <p className="mt-3 rounded-md bg-blue-50 px-3 py-2 text-xs leading-relaxed text-blue-800">
                  Attendance was recorded. We sent a request to link this hospital to your account; its administrator needs to approve it before it becomes an active institutional link.
                </p>
              ) : submitMutation.data?.facilityLinkStatus === "admin_review_required" ? (
                <p className="mt-3 rounded-md bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-800">
                  Attendance was recorded, but this facility relationship needs administrator review before it can become an active institutional link.
                </p>
              ) : null}
              <div className="flex flex-col gap-2.5 mt-6 w-full">
                <Button className="w-full" onClick={() => window.location.href = "/my-cpd-certificates"}>
                  View My CPD Certificates
                </Button>
                <p className="text-[11px] text-muted-foreground">
                  To prevent proxy registration, you can only register your own account.
                </p>
              </div>
            </div>
          ) : !event && (currentEventQuery.data?.openEvents?.length ?? 0) > 1 ? (
            <div className="space-y-3 py-4">
              <p className="text-center text-lg font-semibold">Which session are you attending?</p>
              <p className="text-center text-sm text-muted-foreground">
                Several sessions are running. Choose the one you are in; you can attend only one at a time.
              </p>
              <ul className="space-y-2">
                {(currentEventQuery.data?.openEvents ?? []).map(choice => (
                  <li key={choice.id}>
                    <a
                      className="block rounded-lg border p-3 hover:bg-muted/50"
                      href={`/cpd/register/${institutionId}?eventId=${choice.id}`}
                    >
                      <span className="block font-medium">{choice.name}</span>
                      <span className="block text-xs text-muted-foreground">
                        {[
                          choice.eventDate,
                          choice.scheduledStartTime && choice.scheduledEndTime
                            ? `${choice.scheduledStartTime}–${choice.scheduledEndTime}`
                            : null,
                          choice.presenterName,
                          choice.presenterDepartment,
                        ].filter(Boolean).join(" · ")}
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ) : !event ? (
            <div className="flex flex-col items-center justify-center py-10 text-center">
              <CalendarClock className="mb-4 h-12 w-12 text-muted-foreground" />
              <p className="text-lg font-semibold">Registration is closed</p>
              <p className="mt-2 text-sm text-muted-foreground">
                There is no CPD event open for registration right now. Please check with your CPD
                coordinator.
              </p>
            </div>
          ) : (
            <>
              <div className="mb-6 rounded-md bg-muted/50 p-3 text-center">
                <p className="text-sm font-semibold">{event.name}</p>
                <p className="text-xs text-muted-foreground">
                  {/^\d{4}-\d{2}-\d{2}/.test(event.eventDate)
                    ? formatNckDateTime(event.eventDate, event.scheduledStartTime, event.scheduledEndTime)
                    : event.eventDate}
                </p>
              </div>
              {existingAttendee ? (
                <div className="rounded-lg border bg-muted/30 p-4 text-center">
                  <p className="font-semibold">You are already registered for this event.</p>
                  <div className="mt-3 flex items-center justify-center gap-2 text-sm">
                    <span>Attendance status:</span>
                    <Badge variant={existingAttendee.attendanceStatus === "attendance_verified" ? "default" : "secondary"}>
                      {existingAttendee.attendanceStatus.replaceAll("_", " ")}
                    </Badge>
                  </div>
                  {existingAttendee.attendanceStatus === "attendance_verified" ? (
                    <p className="mt-3 text-xs text-muted-foreground">Attendance has been verified. Your CPD certificate will be available after issuance.</p>
                  ) : existingAttendee.attendanceStatus === "cancelled" || existingAttendee.attendanceStatus === "excused" ? (
                    <p className="mt-3 text-xs text-muted-foreground">This attendance record is not eligible for CPD points or a certificate.</p>
                  ) : !hasPassedQuiz && requiredQuiz ? (
                    <CpdQuizStep
                      quiz={requiredQuiz}
                      attendeeId={existingAttendee.attendeeId}
                      onPassed={() => setQuizPassed(true)}
                    />
                  ) : (
                    <Button
                      type="button"
                      className="mt-4 w-full"
                      onClick={() => event && checkInMutation.mutate({ attendeeId: existingAttendee.attendeeId, eventId: event.id })}
                      disabled={!event || !event.isOpen || ["closed", "archived", "voided", "cancelled", "certificates_issued"].includes(event.lifecycleStatus ?? "") || checkInMutation.isPending}
                    >
                      {checkInMutation.isPending ? "Checking in…" : "Check in for this event"}
                    </Button>
                  )}
                </div>
              ) : (
              <Form {...form}>
                <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-5">
                  <FormField
                    control={form.control}
                    name="fullName"
                    render={() => (
                      <FormItem>
                        <FormLabel>Your name *</FormLabel>
                        <NameFields
                          idPrefix="cpd-name"
                          value={nameParts}
                          onChange={next => { setNameParts(next); form.setValue("fullName", composeFullName(next), { shouldValidate: true }); }}
                          onlyTwoNames={onlyTwoNames}
                          onOnlyTwoNamesChange={setOnlyTwoNames}
                        />
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="email"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Email *</FormLabel>
                        <FormControl>
                          <Input type="email" placeholder="you@example.com" {...field} disabled className="bg-slate-50 cursor-not-allowed text-slate-500" />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="phone"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Phone *</FormLabel>
                        <FormControl>
                          <Input type="tel" placeholder="+2547XXXXXXXX" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="cadre"
                    render={({ field }) => (
                      <FormItem className="space-y-0">
                        <FormControl>
                          <CadreProgressiveSelector
                            value={field.value}
                            onChange={(val) => {
                              field.onChange(val);
                            }}
                            cadreOtherValue={form.watch("cadreOther") || ""}
                            onCadreOtherChange={(val) => form.setValue("cadreOther", val)}
                            subSpecialtyValue={form.watch("subSpecialty") || ""}
                            onSubSpecialtyChange={(val) => form.setValue("subSpecialty", val)}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  {/* Soft profile nudge */}
                  {(() => {
                    const userCadre = (user as any)?.cadre ?? "";
                    const userCadreOther = (user as any)?.cadreOther ?? "";
                    const requiresOther = ["Other Staff", "Other Intern", "Other Student"].includes(cadre);
                    const hasSubspecialty = ["Consultant Physician", "MSN", "HND", "Consultant Physician Student", "MSN Student", "HND Student", "RCO HND"].includes(cadre);
                    
                    let currentCadreOther = "";
                    if (requiresOther) {
                      currentCadreOther = cadreOther || "";
                    } else if (hasSubspecialty) {
                      currentCadreOther = subSpecialty === "Other" ? (cadreOther || "") : (subSpecialty || "");
                    }

                    const isDifferent = cadre && (cadre !== userCadre || currentCadreOther !== userCadreOther);

                    if (!isDifferent) return null;

                    return (
                      <div className="rounded-lg border border-blue-100 bg-blue-50/50 p-3 dark:border-blue-900/30 dark:bg-blue-950/20">
                        <div className="flex gap-2.5">
                          <AlertCircle className="h-5 w-5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                          <div className="space-y-2">
                            <p className="text-xs font-semibold text-blue-800 dark:text-blue-300">
                              Cadre Profile Alignment
                            </p>
                            <p className="text-[11px] leading-relaxed text-blue-700/90 dark:text-blue-400/90">
                              Your selected cadre differs from (or is missing on) your profile. Update your Paeds Resus profile cadre so other features on the platform reflect your correct qualifications?
                            </p>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-7 px-2.5 text-[11px] font-medium border-blue-200 bg-white hover:bg-blue-50 hover:text-blue-800 dark:border-blue-800 dark:bg-slate-950 dark:hover:bg-slate-900"
                              disabled={updateProfileMutation.isPending}
                              onClick={() => {
                                updateProfileMutation.mutate({
                                  name: user?.name || "",
                                  cadre: cadre,
                                  cadreOther: currentCadreOther || null,
                                });
                              }}
                            >
                              {updateProfileMutation.isPending ? "Updating..." : "Update Profile Cadre"}
                            </Button>
                          </div>
                        </div>
                      </div>
                    );
                  })()}

                  <FormField
                    control={form.control}
                    name="department"
                    render={({ field }) => {
                      const registrationDepartments = currentEventQuery.data?.registrationDepartments ?? [];
                      const selectedDepartment = registrationDepartments.find(
                        (department) => department.departmentName === field.value,
                      );

                      return (
                        <FormItem>
                          <FormLabel>Institution Department *</FormLabel>
                          {registrationDepartments.length > 0 ? (
                            <>
                              <Select
                                value={selectedDepartment ? String(selectedDepartment.id) : undefined}
                                onValueChange={(departmentId) => {
                                  const department = registrationDepartments.find((item) => item.id === Number(departmentId));
                                  field.onChange(department?.departmentName ?? "");
                                  form.setValue("facilityDepartmentId", department?.id ?? null, { shouldValidate: true });
                                }}
                              >
                                <SelectTrigger className="w-full">
                                  <SelectValue placeholder="Select your department" />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectGroup>
                                    <SelectLabel>IERS departments</SelectLabel>
                                    {registrationDepartments.map((department) => (
                                      <SelectItem key={department.id} value={String(department.id)}>
                                        {department.parentDepartmentName ? `${department.parentDepartmentName} → ` : ""}{department.departmentName}
                                      </SelectItem>
                                    ))}
                                  </SelectGroup>
                                </SelectContent>
                              </Select>
                              <p className="text-[11px] leading-relaxed text-muted-foreground">
                                Pick the department you work in. If yours is missing, ask your CPD Coordinator to add it.
                              </p>
                            </>
                          ) : (
                            <FormControl>
                              <DepartmentSelectors value={field.value} onChange={field.onChange} />
                            </FormControl>
                          )}
                          <FormMessage />
                        </FormItem>
                      );
                    }}
                  />

                  <FormField
                    control={form.control}
                    name="facilityRelationship"
                    render={({ field }) => (
                      <FormItem className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                        <FormLabel>How does this institution relate to your work? *</FormLabel>
                        <FormControl>
                          <RadioGroup
                            value={field.value}
                            onValueChange={field.onChange}
                            className="mt-2 space-y-3"
                          >
                            <label className="flex cursor-pointer items-start gap-2.5">
                              <RadioGroupItem value="permanent_facility" className="mt-0.5" />
                              <span>
                                <span className="block text-sm font-medium">My permanent facility</span>
                                <span className="block text-xs leading-relaxed text-muted-foreground">
                                  I work here. This becomes my main hospital on Paeds Resus.
                                </span>
                              </span>
                            </label>
                            <label className="flex cursor-pointer items-start gap-2.5">
                              <RadioGroupItem value="locum_outreach" className="mt-0.5" />
                              <span>
                                <span className="block text-sm font-medium">Outreach / locum facility</span>
                                <span className="block text-xs leading-relaxed text-muted-foreground">
                                  I am visiting, on locum or outreach. My main hospital stays the same.
                                </span>
                              </span>
                            </label>
                          </RadioGroup>
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <Button
                    type="submit"
                    className="w-full"
                    disabled={submitMutation.isPending}
                  >
                    {submitMutation.isPending && (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    )}
                    Register Attendance
                  </Button>
                </form>
              </Form>
              )}
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
