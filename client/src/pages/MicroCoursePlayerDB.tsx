import { Link, useParams, useLocation, useSearch } from "wouter";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { 
  Loader2, ArrowLeft, BookOpen, Award, AlertCircle, 
  CheckCircle2, Download, ChevronRight, ChevronLeft,
  GraduationCap, ListChecks, Lock, HelpCircle
} from "lucide-react";
import { useState, useMemo, useEffect } from "react";
import { toast } from "sonner";
import { getAnalyticsSessionId } from "@/lib/analytics-session";
import { cn } from "@/lib/utils";
import { sanitizeCourseHtml } from "@/lib/sanitizeCourseHtml";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "../../../server/routers";
import { getIerpAclsContinuationRoute, getIerpPhase1EvidenceRoute, isAhaProgramSlug, type AhaProgramType } from "@/lib/providerCourseRoutes";
import { PAEDS_RESUS_ILS_PROGRAM_TYPE } from "@shared/institutional-life-support";
import { AhaCertificationPath } from "@/components/AhaCertificationPath";
import { UniversalCapstone } from "@/components/UniversalCapstone";
import { FellowshipSimulation } from "@/components/FellowshipSimulation";
import { formatCognitiveCourseworkDuration } from "@/const/aha-course-metadata";
import {
  examKindFromQuizTitle,
  dedupeQuizRowsByStem,
  shuffleQuestionsDisplayOptions,
  shouldResumeSummativeCheckpoint,
} from "@shared/microcourse-exam-policy";
import { resolveFellowshipCourseFromCandidates } from "@shared/resolve-fellowship-course";
import {
  formatPrerequisiteHint,
  microCourseTrackLabel,
  type MicroCourseTier,
} from "@shared/micro-course-display";
import { ClinicalContentSafetyFooter } from "@/components/ClinicalContentSafetyFooter";
import { SummativeRetryBlockedBanner } from "@/components/SummativeRetryBlockedBanner";
import { examPolicyHref } from "@shared/exam-policy-learner-content";
import type { SummativeBlockKind } from "@shared/microcourse-exam-policy";
import QuizGuideCard from "@/components/QuizGuideCard";
import {
  getOfflineSnapshot,
  getOfflineSnapshotFreshness,
  listOfflineSnapshots,
  offlineStoreKeys,
  type OfflineSnapshotFreshness,
  saveOfflineSnapshot,
} from "@/lib/offline/platformOfflineStore";

type MicroCourseCatalogRow = inferRouterOutputs<AppRouter>["courses"]["listAll"][number];
type FellowshipCatalogRow = inferRouterOutputs<AppRouter>["learning"]["getCourses"][number];
type CourseModuleRow = NonNullable<
  NonNullable<inferRouterOutputs<AppRouter>["learning"]["getCourseDetails"]>["modules"]
>[number];

export default function MicroCoursePlayerDB() {
  const { courseId: routeSlug } = useParams<{ courseId: string }>();
  const { isAuthenticated, user } = useAuth();
  const [isOnline, setIsOnline] = useState(() => typeof navigator === "undefined" || navigator.onLine);
  const [location, navigate] = useLocation();
  const search = useSearch();

  useEffect(() => {
    const updateOnline = () => setIsOnline(navigator.onLine);
    window.addEventListener("online", updateOnline);
    window.addEventListener("offline", updateOnline);
    return () => {
      window.removeEventListener("online", updateOnline);
      window.removeEventListener("offline", updateOnline);
    };
  }, []);

  // `/micro-course/:courseId` or legacy `/course/bls` style paths (no :courseId param)
  const slug = useMemo(() => {
    if (routeSlug) return routeSlug;
    const pathOnly = location.split("?")[0] ?? "";
    const legacy = pathOnly.match(/\/course\/(bls|acls|pals|heartsaver|nrp|instructor)$/);
    return legacy?.[1] ?? routeSlug;
  }, [routeSlug, location]);

  const numericCourseId = useMemo(() => {
    if (!slug) return null;
    const n = parseInt(slug, 10);
    return !isNaN(n) && String(n) === slug ? n : null;
  }, [slug]);

  const ahaProgramFromSlug = useMemo((): AhaProgramType | null => {
    if (slug && isAhaProgramSlug(slug)) return slug;
    return null;
  }, [slug]);

  const ilsProgramFromSlug = slug === "paeds-resus-competency" ? PAEDS_RESUS_ILS_PROGRAM_TYPE : null;
  const programFromQuery = useMemo(() => {
    const fromQuery = new URLSearchParams(search).get("programType");
    if (fromQuery === PAEDS_RESUS_ILS_PROGRAM_TYPE) return PAEDS_RESUS_ILS_PROGRAM_TYPE;
    if (fromQuery && isAhaProgramSlug(fromQuery)) return fromQuery;
    return null;
  }, [search]);
  const programType = programFromQuery ?? ahaProgramFromSlug ?? ilsProgramFromSlug;
  // BLS has more than one curriculum version; the enrollment in the URL tells the
  // server which one this learner is on.
  const requestedEnrollmentId = useMemo(() => {
    const raw = Number(new URLSearchParams(search).get("enrollmentId"));
    return Number.isInteger(raw) && raw > 0 ? raw : undefined;
  }, [search]);

  const requestedPathway = useMemo(() => {
    return new URLSearchParams(search).get("pathway") === "ierp" ? "ierp" as const : undefined;
  }, [search]);
  const isIlsCourse = programType === PAEDS_RESUS_ILS_PROGRAM_TYPE;
  const isAhaCourse = numericCourseId !== null || programType !== null;
  const isInstructor = slug === "instructor";
  const coursesHubPath = isInstructor
    ? "/instructor-portal"
    : isIlsCourse
      ? "/training/institutional-life-support"
      : isAhaCourse
        ? "/aha-courses"
        : "/fellowship";
  const coursesHubReturnLabel = isInstructor
    ? "Return to Instructor Portal"
    : isIlsCourse
      ? "Return to Institutional Life Support"
      : isAhaCourse
        ? "Return to Life Support Courses"
        : "Return to Fellowship Dashboard";

  // ── State ──────────────────────────────────────────────────────────────────
  const [currentModuleIndex, setCurrentModuleIndex] = useState(0);
  const [currentSectionIndex, setCurrentSectionIndex] = useState(0);
  const [showFormativeQuiz, setShowFormativeQuiz] = useState(false);
  const [showDiagnosticQuiz, setShowDiagnosticQuiz] = useState(false);
  const [showSummativeExam, setShowSummativeExam] = useState(false);
  const [showCapstoneSim, setShowCapstoneSim] = useState(false);
  const [showFellowshipSim, setShowFellowshipSim] = useState(false);
  const [showCertificateReady, setShowCertificateReady] = useState(false);
  const [loadingSlow, setLoadingSlow] = useState(false);

  // Persistence for capstone
  useEffect(() => {
    const inProgress = user?.id ? localStorage.getItem(`capstone-in-progress-${user.id}-${slug}`) : null;
    if (inProgress === "true" && !showCertificateReady && !showCapstoneSim) {
      setShowCapstoneSim(true);
    }
  }, [slug, showCertificateReady, showCapstoneSim, user?.id]);
  
  const [quizAnswers, setQuizAnswers] = useState<Record<number, string>>({});
  const [quizSubmitted, setQuizSubmitted] = useState(false);
  const [quizScore, setQuizScore] = useState<number | null>(null);
  const [quizQuestionResults, setQuizQuestionResults] = useState<
    Record<number, { correct: boolean; correctOption: string; explanation?: string | null }>
  >({});
  const [issuedCertNumber, setIssuedCertNumber] = useState<string | null>(null);
  const [feedbackGate, setFeedbackGate] = useState<{ certificateId: number; certNumber: string } | null>(null);
  const [feedbackRating, setFeedbackRating] = useState<number>(0);
  const [feedbackText, setFeedbackText] = useState<string>('');

  useEffect(() => {
    const isExamOrSimActive = (showDiagnosticQuiz || showFormativeQuiz || showSummativeExam)
      ? !quizSubmitted
      : (showCapstoneSim || showFellowshipSim);
      
    if (isExamOrSimActive) {
      document.body.setAttribute('data-active-exam', 'true');
    } else {
      document.body.removeAttribute('data-active-exam');
    }
    return () => {
      document.body.removeAttribute('data-active-exam');
    };
  }, [showDiagnosticQuiz, showFormativeQuiz, showSummativeExam, showCapstoneSim, showFellowshipSim, quizSubmitted]);
  
  // Track progress — persisted to localStorage so resume works on page refresh
  const progressKey = `course-progress-${user?.id ?? "anonymous"}-${slug}`;
  const [maxReachedModuleIndex, setMaxReachedModuleIndex] = useState(() => {
    try { return parseInt(localStorage.getItem(progressKey + '-module') ?? '0', 10) || 0; } catch { return 0; }
  });
  const [maxReachedSectionIndex, setMaxReachedSectionIndex] = useState(0);
  const [backToLastSectionOfModule, setBackToLastSectionOfModule] = useState(false);

  // Capstone state persistence
  const [capstoneInProgress, setCapstoneInProgress] = useState(() => {
    try { return localStorage.getItem(progressKey + '-capstone-in-progress') === 'true'; } catch { return false; }
  });

  // Persist maxReachedModuleIndex whenever it advances
  useEffect(() => {
    try { localStorage.setItem(progressKey + '-module', String(maxReachedModuleIndex)); } catch {}
  }, [maxReachedModuleIndex, progressKey]);

  // Persist capstone state
  useEffect(() => {
    try { if (user?.id) localStorage.setItem(`capstone-in-progress-${user.id}-${slug}`, String(capstoneInProgress)); } catch {}
  }, [capstoneInProgress, progressKey, slug, user?.id]);

  // Capstone should not be auto-restored on mount to avoid trapping the user.
  // It will be triggered manually when reaching the end of modules.

  // ── Queries ────────────────────────────────────────────────────────────────

  // Path A: Fellowship courses — look up via catalog + title match
  const { data: allMicroCourses, isLoading: catalogLoading } = trpc.courses.listAll.useQuery(undefined, {
    enabled: isAuthenticated && !isAhaCourse,
  });
  const catalogTitleBySlug = useMemo(() => {
    const map: Record<string, string> = {};
    allMicroCourses?.forEach((c) => {
      map[c.courseId] = c.title;
    });
    return map;
  }, [allMicroCourses]);
  const microCourseRow = useMemo(
    () =>
      !isAhaCourse ? allMicroCourses?.find((c: MicroCourseCatalogRow) => c.courseId === slug) : undefined,
    [allMicroCourses, slug, isAhaCourse]
  );
  const { data: fellowshipCourses, isLoading: coursesLoading } = trpc.learning.getCourses.useQuery(
    { programType: "fellowship" },
    { enabled: !!microCourseRow }
  );
  const fellowshipDbCourse = useMemo(() => {
    if (!microCourseRow || !fellowshipCourses?.length) return undefined;
    return resolveFellowshipCourseFromCandidates<FellowshipCatalogRow>(fellowshipCourses, {
      title: microCourseRow.title,
      order: microCourseRow.order,
    });
  }, [fellowshipCourses, microCourseRow]);

  const ahaProgram = ahaProgramFromSlug;

  // Path B: AHA — programType resolves stale numeric ids (e.g. /micro-course/1?programType=bls)
  const { data: ahaCourseDetails, isLoading: ahaDetailsLoading, isError: ahaDetailsHasError, error: ahaDetailsError } =
    trpc.learning.getCourseDetails.useQuery(
      {
        courseId: numericCourseId ?? 0,
        programType: programType ?? undefined,
        pathway: requestedPathway,
        enrollmentId: requestedEnrollmentId,
      },
      {
        enabled: isAhaCourse && !!programType,
        // A completed-course review must fail visibly and quickly. Retrying a
        // potentially blocked catalog request keeps the player in a misleading
        // loading state for ~30 seconds and hides the actionable server error.
        retry: false,
      }
    );

  // Unified dbCourse: either fellowship or AHA
  const dbCourse = useMemo(() => {
    if (isAhaCourse && ahaCourseDetails) {
      // Wrap AHA course in the same shape as fellowship course
      return {
        id: ahaCourseDetails.id,
        courseId: String(ahaCourseDetails.id),
        title: ahaCourseDetails.title,
        level: (ahaCourseDetails as any).level ?? 'Intermediate',
        duration: (ahaCourseDetails as any).duration ?? 60,
        programType: (ahaCourseDetails as any).programType ?? programType ?? 'bls',
      };
    }
    // Fellowship: learning content lives on `courses` (numeric id) but
    // courses.complete expects microCourses.courseId slug (e.g. asthma-i).
    if (fellowshipDbCourse && microCourseRow) {
      return {
        id: fellowshipDbCourse.id,
        courseId: microCourseRow.courseId,
        title: fellowshipDbCourse.title ?? microCourseRow.title,
        level: microCourseRow.level ?? 'foundational',
        duration: microCourseRow.duration ?? fellowshipDbCourse.duration ?? 45,
      };
    }
    return null;
  }, [isAhaCourse, ahaCourseDetails, fellowshipDbCourse, microCourseRow, programType]);

  // Unified courseDetails: for AHA use ahaCourseDetails, for fellowship use the separate query
  const { data: fellowshipCourseDetails, isLoading: detailsLoading } = trpc.learning.getCourseDetails.useQuery(
    { courseId: fellowshipDbCourse?.id ?? 0 },
    { enabled: !!fellowshipDbCourse && !isAhaCourse }
  );
  const remoteCourseDetails = isAhaCourse ? ahaCourseDetails : fellowshipCourseDetails;
  const [offlineCourseDetails, setOfflineCourseDetails] = useState<any>(null);
  const [offlineCourseFreshness, setOfflineCourseFreshness] = useState<OfflineSnapshotFreshness | null>(null);
  const courseAggregateId = String(slug ?? programType ?? "");
  const courseDetails = remoteCourseDetails ?? offlineCourseDetails;
  const isUsingOfflineCourse = !remoteCourseDetails && Boolean(offlineCourseDetails);

  useEffect(() => {
    if (!remoteCourseDetails || !courseAggregateId || !user?.id) return;
    const version = String((remoteCourseDetails as any).updatedAt ?? (remoteCourseDetails as any).version ?? "live");
    void saveOfflineSnapshot({
      key: offlineStoreKeys.course(courseAggregateId, version, user.id),
      kind: "course_package",
      aggregateId: courseAggregateId,
      actorId: user.id,
      version,
      payload: remoteCourseDetails,
      savedAt: Date.now(),
      staleAfterMs: 7 * 24 * 60 * 60 * 1000,
      expiresAt: Date.now() + 30 * 24 * 60 * 60 * 1000,
      lastServerSyncAt: Date.now(),
    });
  }, [courseAggregateId, remoteCourseDetails, user?.id]);

  useEffect(() => {
    if (remoteCourseDetails || !courseAggregateId || !user?.id) return;
    void listOfflineSnapshots("course_package", user.id).then((rows) => {
      const match = rows.find((row) => row.aggregateId === courseAggregateId && row.actorId === user.id && getOfflineSnapshotFreshness(row) !== "expired");
      if (match) {
        setOfflineCourseDetails(match.payload);
        setOfflineCourseFreshness(getOfflineSnapshotFreshness(match));
      }
    });
  }, [courseAggregateId, remoteCourseDetails, user?.id]);

  const currentModuleId = useMemo(() => {
    return courseDetails?.modules?.[currentModuleIndex]?.id;
  }, [courseDetails, currentModuleIndex]);

  const { data: remoteModuleContent, isLoading: contentLoading } = trpc.learning.getModuleContent.useQuery(
    { moduleId: currentModuleId ?? 0 },
    { enabled: !!currentModuleId }
  );

  const firstModuleId = courseDetails?.modules?.[0]?.id;
  const [offlineModuleContent, setOfflineModuleContent] = useState<any>(null);
  const [offlineModuleFreshness, setOfflineModuleFreshness] = useState<OfflineSnapshotFreshness | null>(null);
  const [offlineFirstModuleContent, setOfflineFirstModuleContent] = useState<any>(null);
  const { data: remoteFirstModuleContent, isLoading: firstModuleContentLoading } = trpc.learning.getModuleContent.useQuery(
    { moduleId: firstModuleId ?? 0 },
    { enabled: !!firstModuleId && firstModuleId !== currentModuleId }
  );
  const moduleContent = remoteModuleContent ?? offlineModuleContent;
  const firstModuleContent = remoteFirstModuleContent ?? (firstModuleId === currentModuleId ? remoteModuleContent : null) ?? offlineFirstModuleContent;
  const isUsingOfflineModule = !remoteModuleContent && Boolean(offlineModuleContent);

  useEffect(() => {
    if (!remoteModuleContent || !currentModuleId || !user?.id) return;
    const version = String((courseDetails as any)?.updatedAt ?? (courseDetails as any)?.version ?? "live");
    void saveOfflineSnapshot({
      key: offlineStoreKeys.module(currentModuleId, version, user.id),
      kind: "course_module",
      aggregateId: String(currentModuleId),
      actorId: user.id,
      version,
      payload: remoteModuleContent,
      savedAt: Date.now(),
      staleAfterMs: 7 * 24 * 60 * 60 * 1000,
      expiresAt: Date.now() + 30 * 24 * 60 * 60 * 1000,
      lastServerSyncAt: Date.now(),
    });
  }, [courseDetails, currentModuleId, remoteModuleContent, user?.id]);

  useEffect(() => {
    if (remoteModuleContent || !currentModuleId || !user?.id) return;
    void listOfflineSnapshots("course_module", user.id).then((rows) => {
      const match = rows.find((row) => row.aggregateId === String(currentModuleId) && row.actorId === user.id && getOfflineSnapshotFreshness(row) !== "expired");
      if (match) {
        setOfflineModuleContent(match.payload);
        setOfflineModuleFreshness(getOfflineSnapshotFreshness(match));
      }
    });
  }, [currentModuleId, remoteModuleContent, user?.id]);

  useEffect(() => {
    if (!remoteFirstModuleContent || !firstModuleId || !user?.id) return;
    const version = String((courseDetails as any)?.updatedAt ?? (courseDetails as any)?.version ?? "live");
    void saveOfflineSnapshot({
      key: offlineStoreKeys.module(firstModuleId, version, user.id),
      kind: "course_module",
      aggregateId: String(firstModuleId),
      actorId: user.id,
      version,
      payload: remoteFirstModuleContent,
      savedAt: Date.now(),
      staleAfterMs: 7 * 24 * 60 * 60 * 1000,
      expiresAt: Date.now() + 30 * 24 * 60 * 60 * 1000,
      lastServerSyncAt: Date.now(),
    });
  }, [courseDetails, firstModuleId, remoteFirstModuleContent, user?.id]);

  useEffect(() => {
    if (remoteFirstModuleContent || !firstModuleId || !user?.id) return;
    void listOfflineSnapshots("course_module", user.id).then((rows) => {
      const match = rows.find((row) => row.aggregateId === String(firstModuleId) && row.actorId === user.id && getOfflineSnapshotFreshness(row) !== "expired");
      if (match) setOfflineFirstModuleContent(match.payload);
    });
  }, [firstModuleId, remoteFirstModuleContent, user?.id]);

  const { data: myEnrollments } = trpc.courses.getUserEnrollments.useQuery(undefined, {
    enabled: isAuthenticated,
  });
  const { data: myAhaEnrollments } = trpc.courses.getMyAhaEnrollments.useQuery(undefined, {
    enabled: isAuthenticated && isAhaCourse && !isIlsCourse,
  });
  const ilsEnrollmentQuery = trpc.institutionalLifeSupport.getMyEnrollment.useQuery(undefined, {
    enabled: isAuthenticated && isIlsCourse,
  });

  const prerequisiteBlocked = useMemo(() => {
    if (isAhaCourse || !microCourseRow?.prerequisiteId) return false;
    const prereqSlug = microCourseRow.prerequisiteId;
    const prereq = myEnrollments?.find((e) => e.course?.courseId === prereqSlug);
    return prereq?.enrollmentStatus !== "completed";
  }, [isAhaCourse, microCourseRow, myEnrollments]);

  const enrollment = useMemo(() => {
    if (isAhaCourse) {
      if (isIlsCourse) return ilsEnrollmentQuery.data as any;
      const pt =
        ahaProgram ??
        ((ahaCourseDetails as { programType?: string } | undefined)?.programType as AhaProgramType | undefined) ??
        "bls";
      return myAhaEnrollments?.find((e: any) => e.programType === pt) as any;
    }
    return myEnrollments?.find((e) => e.course?.courseId === slug);
  }, [isAhaCourse, isIlsCourse, ilsEnrollmentQuery.data, myAhaEnrollments, myEnrollments, slug, ahaProgram, ahaCourseDetails]);

  const microEnrollmentId = (enrollment as { id?: number } | undefined)?.id;
  const { data: examState } = trpc.learning.getMicroCourseExamState.useQuery(
    { enrollmentId: microEnrollmentId ?? 0 },
    { enabled: !!microEnrollmentId }
  );

  const [summativeShuffleSeed, setSummativeShuffleSeed] = useState<number | null>(null);
  const [quizOptionShuffleSeed, setQuizOptionShuffleSeed] = useState<number | null>(null);

  useEffect(() => {
    if (showSummativeExam && summativeShuffleSeed === null) {
      setSummativeShuffleSeed(Date.now());
    }
    if (!showSummativeExam) {
      setSummativeShuffleSeed(null);
    }
  }, [showSummativeExam, summativeShuffleSeed]);

  useEffect(() => {
    const quizOpen = showDiagnosticQuiz || showFormativeQuiz;
    if (quizOpen && quizOptionShuffleSeed === null) {
      setQuizOptionShuffleSeed(Date.now());
    }
    if (!quizOpen) {
      setQuizOptionShuffleSeed(null);
    }
  }, [showDiagnosticQuiz, showFormativeQuiz, quizOptionShuffleSeed]);

  const { data: shuffledSummative } = trpc.learning.getSummativeExamQuestions.useQuery(
    {
      enrollmentId: microEnrollmentId ?? 0,
      summativeQuizId: examState?.summativeQuizId ?? 0,
      shuffleSeed: summativeShuffleSeed ?? undefined,
    },
    {
      enabled:
        showSummativeExam &&
        !!microEnrollmentId &&
        !!examState?.summativeQuizId &&
        summativeShuffleSeed !== null,
    }
  );

  const ahaProgramForUi = useMemo((): AhaProgramType | null => {
    if (!isAhaCourse || isIlsCourse) return null;
    const pt =
      ahaProgram ??
      ((ahaCourseDetails as { programType?: string } | undefined)?.programType as AhaProgramType | undefined);
    return pt && isAhaProgramSlug(pt) ? pt : null;
  }, [isAhaCourse, isIlsCourse, ahaProgram, ahaCourseDetails]);

  const ahaCertState = useMemo(() => {
    const enrol = enrollment as {
      cognitiveModulesComplete?: boolean | null;
      practicalSkillsSignedOff?: boolean | null;
    } | undefined;
    const cognitiveComplete = enrol?.cognitiveModulesComplete ?? false;
    const practicalSignedOff = enrol?.practicalSkillsSignedOff ?? false;
    return {
      cognitiveComplete,
      practicalSignedOff,
      certificateIssued: cognitiveComplete && practicalSignedOff,
    };
  }, [enrollment]);

  // ── Resume Progress Query ──────────────────────────────────────────────────
  // Only fire once we have both courseDetails (to know the courseId) and
  // enrollment (to scope progress rows to this enrollment).
  const resumeQuery = trpc.learning.getResumeModule.useQuery(
    {
      courseId: courseDetails?.id ?? 0,
      enrollmentId: (enrollment as any)?.id ?? 0,
    },
    {
      enabled: !!courseDetails?.id && !!(enrollment as any)?.id,
      // Only fetch once on mount — we don't want to jump the user mid-session
      staleTime: Infinity,
    }
  );

  // On first load, jump to the first incomplete module.
  // In review mode (course already completed) we always start from module 1
  // so the user can browse freely instead of landing on the final exam.
  const [hasResumed, setHasResumed] = useState(false);
  const [diagnosticPrompted, setDiagnosticPrompted] = useState(false);
  // Wouter's location value is the pathname; query parameters are exposed by
  // useSearch(). Reading review=true from location therefore left the player
  // on the completion screen even after the URL changed successfully.
  const isReviewModeRequested = new URLSearchParams(search).get("review") === "true";
  const isCompletedAhaCourse = isAhaCourse && Boolean((enrollment as { cognitiveModulesComplete?: boolean } | undefined)?.cognitiveModulesComplete);
  const isReviewMode = enrollment?.enrollmentStatus === 'completed' || isCompletedAhaCourse || isReviewModeRequested;
  const isIerpBlsCompletion = requestedPathway === "ierp" && ahaProgramForUi === "bls";
  const isIerpAclsCompletion = requestedPathway === "ierp" && ahaProgramForUi === "acls";
  const ierpAclsContinuationRoute = useMemo(() => {
    const aclsEnrollment = myAhaEnrollments?.find((row: any) => row.programType === "acls");
    return getIerpAclsContinuationRoute(aclsEnrollment?.id, aclsEnrollment?.courseId ?? undefined);
  }, [myAhaEnrollments]);

  useEffect(() => {
    if (isReviewMode || diagnosticPrompted || !examState) return;
    if (examState.diagnosticRequired && !examState.diagnosticCompleted) {
      setShowDiagnosticQuiz(true);
      setDiagnosticPrompted(true);
    }
  }, [examState, isReviewMode, diagnosticPrompted]);

  useEffect(() => {
    if (hasResumed) return;
    if (resumeQuery.data == null) return;
    if (isAhaCourse && examState == null) return;
    // A failed AHA summative attempt is a checkpoint. Resume directly at the
    // exam instead of reopening the last incomplete module or capstone.
    if (
      isAhaCourse &&
      examState &&
      shouldResumeSummativeCheckpoint({
        attempts: examState.summativeAttempts,
        score: examState.summativeScore,
      })
    ) {
      const finalModuleIndex = Math.max(0, (courseDetails?.modules?.length ?? 1) - 1);
      setCurrentModuleIndex(finalModuleIndex);
      setMaxReachedModuleIndex(finalModuleIndex);
      setShowFormativeQuiz(false);
      setShowCapstoneSim(false);
      setShowCertificateReady(false);
      setShowSummativeExam(true);
      setHasResumed(true);
      return;
    }
    const { resumeIndex, allCompleted } = resumeQuery.data as { resumeIndex: number; totalModules: number; allCompleted?: boolean };
    // Skip the resume jump when the course is fully completed — review mode
    // always begins at module 1 (index 0) so the user can read from the start.
    if (!isReviewMode && !allCompleted && resumeIndex > 0) {
      setCurrentModuleIndex(resumeIndex);
      setMaxReachedModuleIndex(resumeIndex);
    }
    // In review mode, unlock all modules so the step-nav is fully clickable.
    if (allCompleted || isReviewMode) {
      setMaxReachedModuleIndex(Infinity);
    }
    setHasResumed(true);
  }, [resumeQuery.data, hasResumed, examState, isAhaCourse, isReviewMode, courseDetails?.modules?.length]);

  useEffect(() => {
    if (!hasResumed || isReviewMode || !user?.id || !slug || !currentModuleId) return;
    try {
      const raw = localStorage.getItem(`${progressKey}-section-${currentModuleIndex}`);
      const savedSection = raw == null ? 0 : Number.parseInt(raw, 10);
      if (Number.isFinite(savedSection) && savedSection >= 0) {
        setCurrentSectionIndex(savedSection);
        setMaxReachedSectionIndex(savedSection);
      }
    } catch {
      // Resume is a convenience; an unavailable local store must not block learning.
    }
  }, [currentModuleId, currentModuleIndex, hasResumed, isReviewMode, progressKey, slug, user?.id]);

  useEffect(() => {
    if (!user?.id || !slug) return;
    try {
      localStorage.setItem(`${progressKey}-section-${currentModuleIndex}`, String(currentSectionIndex));
    } catch {
      // Best-effort persistence only.
    }
  }, [currentModuleIndex, currentSectionIndex, progressKey, slug, user?.id]);

  // ── Mutations ──────────────────────────────────────────────────────────────
  const utils = trpc.useUtils();
  const ensureMicroEnrollment = trpc.courses.ensureMicroCourseEnrollment.useMutation({
    onSuccess: (result) => {
      if (result.success) {
        void utils.courses.getUserEnrollments.invalidate();
      }
    },
  });

  // Fellowship: auto-create enrollment row on first visit (mirrors AHA path)
  const [ensureEnrollmentAttempted, setEnsureEnrollmentAttempted] = useState(false);
  useEffect(() => {
    if (isAhaCourse || !slug || !isAuthenticated || enrollment || ensureEnrollmentAttempted) return;
    setEnsureEnrollmentAttempted(true);
    ensureMicroEnrollment.mutate({ courseId: slug });
  }, [isAhaCourse, slug, isAuthenticated, enrollment, ensureEnrollmentAttempted, ensureMicroEnrollment]);

  const completeModuleMutation = trpc.learning.completeModule.useMutation({
    onSuccess: () => {
      void utils.courses.getUserEnrollments.invalidate();
    },
  });
  const trackProductActivity = trpc.events.trackEvent.useMutation();

  const markAhaCognitive = trpc.courses.markAhaCognitiveComplete.useMutation({
    onSuccess: (data) => {
      if (data.success && data.certificateNumber) {
        setIssuedCertNumber(data.certificateNumber);
        toast.success(`Cognitive certificate issued! #${data.certificateNumber}`);
      }
      if (data.success) {
        void utils.certificates.getMyCertificates.invalidate();
        void utils.fellowship.getProgress.invalidate();
        trackProductActivity.mutate({
          eventType: "micro_course",
          eventName: "AHA cognitive pathway completed",
          pageUrl: typeof window !== "undefined" ? window.location.pathname : "/micro-course",
          sessionId: getAnalyticsSessionId(),
          eventData: {
            courseSlug: slug,
            programType,
            certificateIssued: !!data.certificateNumber,
          },
        });
      }
    },
  });

  const markIlsCognitive = trpc.courses.markIlsCognitiveComplete.useMutation({
    onSuccess: (data) => {
      if (data.success) {
        if (data.certificateNumber) setIssuedCertNumber(data.certificateNumber);
        toast.success(data.certificateIssued ? "Paeds Resus competency certificate issued." : "Knowledge checks complete. Your practical assessment is the next step.");
        void utils.courses.getUserEnrollments.invalidate();
        void utils.certificates.getMyCertificates.invalidate();
        trackProductActivity.mutate({
          eventType: "micro_course",
          eventName: "Paeds Resus Institutional Life Support cognitive pathway completed",
          pageUrl: typeof window !== "undefined" ? window.location.pathname : "/micro-course",
          sessionId: getAnalyticsSessionId(),
          eventData: { courseSlug: slug, programType: PAEDS_RESUS_ILS_PROGRAM_TYPE },
        });
      }
    },
    onError: (error) => toast.error(error.message || "Could not record the Institutional Life Support completion."),
  });

  const completeCourse = trpc.courses.complete.useMutation({
    onSuccess: (data) => {
      if (data.success) {
        if (data.certificateNumber) {
          setIssuedCertNumber(data.certificateNumber);
          toast.success(`Certificate issued! #${data.certificateNumber}`);
        } else {
          toast.success("Course completed!");
        }
        void utils.courses.getUserEnrollments.invalidate();
        void utils.certificates.getMyCertificates.invalidate();
        void utils.fellowship.getProgress.invalidate();
        trackProductActivity.mutate({
          eventType: "micro_course",
          eventName: "Micro-course completed",
          pageUrl: typeof window !== "undefined" ? window.location.pathname : "/micro-course",
          sessionId: getAnalyticsSessionId(),
          eventData: {
            courseSlug: slug,
            certificateIssued: !!data.certificateNumber,
          },
        });
      } else {
        toast.error(data.message || "Failed to complete course");
      }
    },
    onError: (error) => {
      toast.error(error.message || "Could not issue certificate. Please try again.");
    },
  });

  useEffect(() => {
    if (!markAhaCognitive.isSuccess || isReviewModeRequested) return;
    if (!isIerpBlsCompletion && !isIerpAclsCompletion) return;
    const destination = isIerpBlsCompletion ? ierpAclsContinuationRoute : getIerpPhase1EvidenceRoute();
    const timer = window.setTimeout(() => navigate(destination), 2500);
    return () => window.clearTimeout(timer);
  }, [ierpAclsContinuationRoute, isIerpAclsCompletion, isIerpBlsCompletion, isReviewModeRequested, markAhaCognitive.isSuccess, navigate]);

  const downloadCert = trpc.certificates.download.useMutation();
  const submitFeedbackMutation = trpc.certificates.submitDownloadFeedback.useMutation();

  const handleDownload = (certNumber: string) => {
    downloadCert.mutate(
      { certificateNumber: certNumber },
      {
        onSuccess: (res) => {
          if (res.success && res.pdfBase64) {
            try {
              const byteCharacters = atob(res.pdfBase64);
              const byteNumbers = new Array(byteCharacters.length);
              for (let i = 0; i < byteCharacters.length; i++) {
                byteNumbers[i] = byteCharacters.charCodeAt(i);
              }
              const byteArray = new Uint8Array(byteNumbers);
              const blob = new Blob([byteArray], { type: 'application/pdf' });
              const blobUrl = URL.createObjectURL(blob);
              
              const a = document.createElement("a");
              a.href = blobUrl;
              a.download = res.filename || `certificate-${certNumber}.pdf`;
              document.body.appendChild(a);
              a.click();
              document.body.removeChild(a);
              URL.revokeObjectURL(blobUrl);
              toast.success("Certificate downloaded!");
            } catch (err) {
              console.error("PDF download error:", err);
              toast.error("Failed to process certificate file.");
            }
          } else if ((res as any).error === 'feedback_required' && (res as any).certificateId) {
            setFeedbackGate({ certificateId: (res as any).certificateId, certNumber: certNumber });
          } else {
            toast.error((res as any).error || "Download failed.");
          }
        },
        onError: (e) => toast.error(e.message || "Download failed."),
      }
    );
  };

  // AHA-ENROLL-1: Upsert enrollment row before first quiz submit
  const ensureAhaEnrollmentMutation = trpc.courses.ensureAhaEnrollment.useMutation();

  const applyQuizAttemptResult = (result: any) => {
    setQuizScore(result.score);
    setQuizSubmitted(true);
    if (Array.isArray(result.questionResults)) {
      const mapped: Record<
        number,
        { correct: boolean; correctOption: string; explanation?: string | null }
      > = {};
      for (const row of result.questionResults) {
        if (row?.questionId != null) {
          mapped[row.questionId] = {
            correct: !!row.correct,
            correctOption: row.correctOption ?? "",
            explanation: row.explanation ?? null,
          };
        }
      }
      setQuizQuestionResults(mapped);
    }
    void utils.courses.getUserEnrollments.invalidate();
    void utils.learning.getMicroCourseExamState.invalidate();

    if (result.passed) {
      toast.success(
        showSummativeExam
          ? "Summative exam passed!"
          : showDiagnosticQuiz
            ? "Diagnostic saved."
            : "Module quiz passed!"
      );
    } else {
      toast.error(`Score: ${result.score}%. Passing is ${result.passingScore}%`);
    }
  };

  const submitQuizMutation = trpc.learning.recordQuizAttempt.useMutation({
    onSuccess: applyQuizAttemptResult,
    onError: (err) => {
      toast.error(err.message || "Could not submit quiz. Please try again.");
    },
  });

  // Every submitted capstone phase is saved so the owner can see which steps learners struggle with. Failures here are silent.
  const recordCapstoneStepAttemptMutation = trpc.learning.recordCapstoneStepAttempt.useMutation({ onError: () => undefined });
  const recordCapstoneMutation = trpc.learning.recordCapstoneSimulation.useMutation({
    onError: (err) => {
      toast.error(err.message || "Could not save the simulation result. Please try again.");
    },
  });

  const completeFellowshipSimulation = trpc.learning.completeFellowshipSimulation.useMutation({
    onSuccess: () => {
      void utils.learning.getMicroCourseExamState.invalidate();
    },
    onError: (err) => {
      toast.error(err.message || "Could not save simulation progress.");
    },
  });

  useEffect(() => {
    if (!submitQuizMutation.isPending) return;
    const timeoutId = window.setTimeout(() => {
      toast.error(
        "Submit is taking longer than expected. Check your connection — your answers may still be saving."
      );
    }, 45_000);
    return () => window.clearTimeout(timeoutId);
  }, [submitQuizMutation.isPending]);

  // ── Handlers ───────────────────────────────────────────────────────────────
  const modules = (courseDetails?.modules ?? []) as CourseModuleRow[];
  const sections = moduleContent?.sections ?? [];
  const quizzes = moduleContent?.quizzes ?? [];
  const [isDownloadingOffline, setIsDownloadingOffline] = useState(false);
  const [offlineDownloadProgress, setOfflineDownloadProgress] = useState(0);

  const downloadCourseOffline = async () => {
    if (!isOnline || !courseDetails || !courseAggregateId || !user?.id || modules.length === 0) return;
    setIsDownloadingOffline(true);
    setOfflineDownloadProgress(0);
    const version = String((courseDetails as any).updatedAt ?? (courseDetails as any).version ?? "live");
    const now = Date.now();
    try {
      await saveOfflineSnapshot({
        key: offlineStoreKeys.course(courseAggregateId, version, user.id),
        kind: "course_package",
        aggregateId: courseAggregateId,
        actorId: user.id,
        version,
        payload: courseDetails,
        savedAt: now,
        staleAfterMs: 7 * 24 * 60 * 60 * 1000,
        expiresAt: now + 30 * 24 * 60 * 60 * 1000,
        lastServerSyncAt: now,
      });
      for (const [index, module] of modules.entries()) {
        if (!module?.id) continue;
        const content = await utils.learning.getModuleContent.fetch({ moduleId: Number(module.id) });
        if (content) {
          await saveOfflineSnapshot({
            key: offlineStoreKeys.module(Number(module.id), version, user.id),
            kind: "course_module",
            aggregateId: String(module.id),
            actorId: user.id,
            version,
            payload: content,
            savedAt: now,
            staleAfterMs: 7 * 24 * 60 * 60 * 1000,
            expiresAt: now + 30 * 24 * 60 * 60 * 1000,
            lastServerSyncAt: now,
          });
        }
        setOfflineDownloadProgress(Math.round(((index + 1) / modules.length) * 100));
      }
      setOfflineCourseFreshness("fresh");
      toast.success("Course content saved for offline reading. Server grading and certification remain online-only.");
    } catch (error) {
      console.error("Offline course download failed", error);
      toast.error("The course could not be fully saved. Check your connection and available device storage.");
    } finally {
      setIsDownloadingOffline(false);
    }
  };
  const isLastModule = currentModuleIndex === modules.length - 1;
  const diagnosticQuiz = useMemo(() => {
    const list = firstModuleContent?.quizzes ?? [];
    return list.find((q: { title?: string }) => examKindFromQuizTitle(q.title) === "diagnostic");
  }, [firstModuleContent]);
  const summativeQuiz = useMemo(() => {
    const base =
      quizzes.find((q: { title?: string }) => examKindFromQuizTitle(q.title) === "summative") ??
      quizzes.find((q: { title?: string }) => examKindFromQuizTitle(q.title) !== "diagnostic");
    if (!showSummativeExam || !shuffledSummative || !base) return base;
    return {
      ...base,
      id: examState?.summativeQuizId ?? base.id,
      passingScore: shuffledSummative.passPercent,
      questions: shuffledSummative.questions.map((q) => ({
        id: q.id,
        question: q.question,
        options: q.options,
      })),
    };
  }, [quizzes, showSummativeExam, shuffledSummative, examState?.summativeQuizId]);
  const activeQuiz = showDiagnosticQuiz
    ? diagnosticQuiz
    : showSummativeExam
      ? summativeQuiz
      : quizzes.find((q: { title?: string }) => examKindFromQuizTitle(q.title) === "formative");

  const displayQuiz = useMemo(() => {
    if (!activeQuiz?.questions?.length) return activeQuiz;
    const deduped = dedupeQuizRowsByStem(
      activeQuiz.questions.map((q: { id?: number; question?: string }) => ({
        ...q,
        question: q.question ?? "",
      }))
    );
    const base =
      deduped.length === activeQuiz.questions.length
        ? activeQuiz
        : { ...activeQuiz, questions: deduped };
    // Summative options are shuffled server-side via getSummativeExamQuestions.
    if (showSummativeExam || !quizOptionShuffleSeed) return base;
    return {
      ...base,
      questions: shuffleQuestionsDisplayOptions(base.questions, quizOptionShuffleSeed),
    };
  }, [activeQuiz, showSummativeExam, quizOptionShuffleSeed]);
  const isSummativeExamActive =
    showSummativeExam || examKindFromQuizTitle(activeQuiz?.title) === "summative";

  useEffect(() => {
    if (!backToLastSectionOfModule || contentLoading || !currentModuleId) return;
    const lastSectionIdx = sections.length > 0 ? sections.length - 1 : 0;
    setCurrentSectionIndex(lastSectionIdx);
    setBackToLastSectionOfModule(false);
    window.scrollTo(0, 0);
  }, [backToLastSectionOfModule, contentLoading, currentModuleId, sections.length]);

  const resetQuizState = () => {
    setQuizAnswers({});
    setQuizSubmitted(false);
    setQuizScore(null);
    setQuizQuestionResults({});
  };

  const goToPreviousStep = (exitAtStart: boolean) => {
    if (showCertificateReady || showSummativeExam || showCapstoneSim || showFellowshipSim) {
      setShowCertificateReady(false);
      setShowSummativeExam(false);
      setShowCapstoneSim(false);
      setShowFellowshipSim(false);
      setShowFormativeQuiz(false);
      resetQuizState();
      setCurrentModuleIndex(Math.max(0, modules.length - 1));
      setBackToLastSectionOfModule(true);
      return;
    }
    if (showDiagnosticQuiz) {
      setShowDiagnosticQuiz(false);
      resetQuizState();
      return;
    }
    if (showFormativeQuiz) {
      setShowFormativeQuiz(false);
      resetQuizState();
      setCurrentSectionIndex(sections.length > 0 ? sections.length - 1 : 0);
      window.scrollTo(0, 0);
      return;
    }
    if (currentSectionIndex > 0) {
      setCurrentSectionIndex(currentSectionIndex - 1);
      window.scrollTo(0, 0);
      return;
    }
    if (currentModuleIndex > 0) {
      setShowFormativeQuiz(false);
      setShowSummativeExam(false);
      setShowCertificateReady(false);
      setCurrentModuleIndex(currentModuleIndex - 1);
      setBackToLastSectionOfModule(true);
      return;
    }
    if (exitAtStart) {
      navigate(coursesHubPath);
    }
  };

  const handleHeaderBack = () => goToPreviousStep(true);
  const canGoBackInContent = currentSectionIndex > 0 || currentModuleIndex > 0;

  const handleNextSection = () => {
    if (currentSectionIndex < sections.length - 1) {
      const nextIdx = currentSectionIndex + 1;
      setCurrentSectionIndex(nextIdx);
      if (nextIdx > maxReachedSectionIndex) {
        setMaxReachedSectionIndex(nextIdx);
      }
      window.scrollTo(0, 0);
    } else if (
      quizzes.some(
        (q: { title?: string }) =>
          examKindFromQuizTitle(q.title) === "formative" ||
          (!q.title?.toLowerCase().startsWith("summative") &&
            !q.title?.toLowerCase().startsWith("diagnostic"))
      )
    ) {
      // Show formative quiz after last section (not summative/diagnostic)
      setShowFormativeQuiz(true);
      setQuizAnswers({});
      setQuizSubmitted(false);
      setQuizScore(null);
      window.scrollTo(0, 0);
    } else {
      // No quiz, move to next module
      handleModuleTransition();
    }
  };

  const handleModuleTransition = () => {
    // Persist module completion to the DB before advancing
    if (currentModuleId && (enrollment as any)?.id) {
      completeModuleMutation.mutate({
        moduleId: currentModuleId,
        enrollmentId: (enrollment as any).id,
      });
    }

    const isPals = programType === "pals";
    const totalModules = modules.length;

    if (currentModuleIndex < totalModules - 1) {
      const nextIdx = currentModuleIndex + 1;
      setCurrentModuleIndex(nextIdx);
      setCurrentSectionIndex(0);
      setMaxReachedSectionIndex(0);
      setShowFormativeQuiz(false);
      setShowSummativeExam(false);
      setShowCapstoneSim(false);
      if (nextIdx > maxReachedModuleIndex) {
        setMaxReachedModuleIndex(nextIdx);
      }
      window.scrollTo(0, 0);
    } else {
      // All cognitive modules finished
      // Show Capstone as the next step after the last module for all AHA courses
      if (examState?.capstoneRequired && !examState.capstonePassed) {
        setShowCapstoneSim(true);
        setShowFormativeQuiz(false);
        setShowSummativeExam(false);
        window.scrollTo(0, 0);
      } else if (
        microCourseRow &&
        !isAhaCourse &&
        examState?.fellowshipSimRequired &&
        !examState?.fellowshipSimPassed
      ) {
        // For fellowship courses with a configured simulation, show it after all modules
        setShowFellowshipSim(true);
        setShowFormativeQuiz(false);
        setShowSummativeExam(false);
        setShowCapstoneSim(false);
        window.scrollTo(0, 0);
      } else {
        // Otherwise go straight to Summative Exam
        setShowSummativeExam(true);
        setShowFormativeQuiz(false);
        setShowCapstoneSim(false);
        setQuizAnswers({});
        setQuizSubmitted(false);
        setQuizScore(null);
        window.scrollTo(0, 0);
      }
    }
  };

  const doSubmitQuiz = (enrollmentId: number) => {
    const quiz = displayQuiz;
    if (!quiz) {
      toast.error("Quiz is not ready yet. Please wait a moment and try again.");
      return;
    }
    const moduleIdForQuiz = showDiagnosticQuiz
      ? (firstModuleId ?? currentModuleId!)
      : showSummativeExam
        ? (modules[modules.length - 1]?.id ?? currentModuleId!)
        : currentModuleId!;
    let correct = 0;
    quiz.questions.forEach((q: any, idx: number) => {
      const userAnswer = quizAnswers[q.id] ?? quizAnswers[idx];
      // Safe correctAnswer resolution — stored as plain string or JSON string
      let correctAnswer: string;
      try {
        const parsed = typeof q.correctAnswer === 'string' ? JSON.parse(q.correctAnswer) : q.correctAnswer;
        correctAnswer = typeof parsed === 'string' ? parsed : String(parsed);
      } catch {
        correctAnswer = typeof q.correctAnswer === 'string' ? q.correctAnswer : String(q.correctAnswer);
      }
      if (userAnswer === correctAnswer) correct++;
    });
    const score = Math.round((correct / quiz.questions.length) * 100);
    const submissionQuizId = showSummativeExam ? examState?.summativeQuizId : quiz.id;
    if (!submissionQuizId) {
      toast.error("The summative quiz is still loading. Please wait a moment and try again.");
      return;
    }
    submitQuizMutation.mutate({
      enrollmentId,
      quizId: submissionQuizId,
      answers: quiz.questions.map((q: any, idx: number) => ({
        questionId: q.id,
        answer: quizAnswers[q.id] ?? quizAnswers[idx] ?? "",
      })),
    });
  };

  const handleQuizSubmit = () => {
    const quiz = displayQuiz;
    if (!quiz) return;

    if (enrollment?.id) {
      doSubmitQuiz(enrollment.id);
    } else if (isIlsCourse) {
      toast.error("Start and pay for the Institutional Life Support programme before submitting a knowledge check.");
    } else if (isAhaCourse) {
      const pt = (dbCourse as any)?.programType ?? programType ?? 'bls';
      ensureAhaEnrollmentMutation.mutate(
        { programType: pt as any },
        {
          onSuccess: (result) => {
            if (result.success && result.enrollmentId) {
              doSubmitQuiz(result.enrollmentId);
            } else {
              toast.error('Could not create enrollment. Please try again.');
            }
          },
          onError: () => toast.error('Enrollment setup failed. Please try again.'),
        }
      );
    } else if (slug) {
      ensureMicroEnrollment.mutate(
        { courseId: slug },
        {
          onSuccess: (result) => {
            if (result.success && result.enrollmentId) {
              void utils.courses.getUserEnrollments.invalidate();
              doSubmitQuiz(result.enrollmentId);
            } else {
              toast.error(result.error || 'Could not create enrollment. Please try again.');
            }
          },
          onError: () => toast.error('Enrollment setup failed. Please try again.'),
        }
      );
    } else {
      toast.error('Enrollment not found. Please refresh and try again.');
    }
  };

  const handleFellowshipSimComplete = async (opts?: { advanceToSummative?: boolean }) => {
    const advance = opts?.advanceToSummative ?? !examState?.fellowshipSimPassed;
    if (enrollment?.id && microCourseRow && !examState?.fellowshipSimPassed) {
      try {
        await completeFellowshipSimulation.mutateAsync({
          enrollmentId: enrollment.id,
          courseId: microCourseRow.courseId,
          level: microCourseRow.level as "foundational" | "advanced",
        });
      } catch {
        return;
      }
    }
    setShowFellowshipSim(false);
    if (advance) {
      setShowSummativeExam(true);
      setQuizAnswers({});
      setQuizSubmitted(false);
      setQuizScore(null);
      setQuizQuestionResults({});
      window.scrollTo(0, 0);
    }
  };

  const summativeNavUnlocked =
    (isLastModule && (maxReachedSectionIndex >= sections.length - 1 || isReviewMode)) &&
    (!examState?.capstoneRequired || examState?.capstonePassed || isReviewMode) &&
    (!examState?.fellowshipSimRequired || examState?.fellowshipSimPassed || isReviewMode);

  const handleFinalSubmit = () => {
    if (!dbCourse) return;
    if (isIlsCourse) {
      const enrollmentId = (enrollment as any)?.id ?? 0;
      if (!enrollmentId) {
        toast.error("Your Institutional Life Support enrollment could not be found. Return to the programme page and try again.");
        return;
      }
      markIlsCognitive.mutate({ enrollmentId });
    } else if (isAhaCourse) {
      // AHA: issue cognitive gatepass certificate
      const pt = (dbCourse as any).programType ?? programType ?? 'bls';
      const enrollmentId = (enrollment as any)?.id ?? 0;
      markAhaCognitive.mutate({ enrollmentId, programType: pt as AhaProgramType });
    } else {
      const microCourseSlug = microCourseRow?.courseId ?? slug;
      if (!microCourseSlug) {
        toast.error("Could not resolve this course. Return to Fellowship and open the course again.");
        return;
      }
      completeCourse.mutate({ courseId: microCourseSlug });
    }
  };

  // ── Loading States ─────────────────────────────────────────────────────────
  const isLoading = isAhaCourse
    ? ahaDetailsLoading
    : (catalogLoading || coursesLoading || detailsLoading);
  useEffect(() => {
    if (!isLoading) {
      setLoadingSlow(false);
      return;
    }
    const timeout = window.setTimeout(() => setLoadingSlow(true), 10_000);
    return () => window.clearTimeout(timeout);
  }, [isLoading]);
  const ahaAccessErrorMessage = ahaDetailsError?.message?.trim() ?? "";
  const isAhaPathwayMissing = isAhaCourse && Boolean(
    ahaAccessErrorMessage.startsWith("Choose NERP") ||
    ahaAccessErrorMessage.startsWith("Choose an approved")
  );
  const isAhaAccessBlocked = isAhaCourse && Boolean(ahaDetailsHasError && ahaAccessErrorMessage);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-center">
          <Loader2 className="w-8 h-8 animate-spin mx-auto mb-2 text-primary" />
          <p className="text-sm text-muted-foreground">
            {loadingSlow
              ? "Course content is taking longer than expected."
              : "Loading interactive experience..."}
          </p>
          {loadingSlow && (
            <div className="mt-4 flex flex-col items-center gap-2">
              <p className="max-w-sm text-xs text-muted-foreground">
                Your progress is safe. Retry the request or return to the Life Support Courses hub.
              </p>
              <div className="flex flex-wrap justify-center gap-2">
                <Button size="sm" onClick={() => window.location.reload()}>
                  Retry loading
                </Button>
                <Button size="sm" variant="outline" onClick={() => navigate(coursesHubPath)}>
                  Return to courses
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (!isAhaCourse && prerequisiteBlocked && !isReviewMode) {
    const hint = microCourseRow?.prerequisiteId
      ? formatPrerequisiteHint(microCourseRow.prerequisiteId, catalogTitleBySlug)
      : "Complete the foundational course first";
    return (
      <div className="min-h-screen bg-background p-4 flex flex-col items-center justify-center text-center max-w-lg mx-auto">
        <Lock className="w-12 h-12 text-amber-600 mb-4" />
        <h2 className="text-xl font-bold mb-2">Foundational course required</h2>
        <p className="text-muted-foreground mb-6">{hint} before starting this advanced course.</p>
        <Button onClick={() => navigate(coursesHubPath)}>{coursesHubReturnLabel}</Button>
      </div>
    );
  }

  if (!dbCourse || (!isAhaCourse && !microCourseRow)) {
    return (
      <div className="min-h-screen bg-background p-4 flex flex-col items-center justify-center text-center">
        <AlertCircle className="w-12 h-12 text-destructive mb-4" />
        <h2 className="text-xl font-bold mb-2">{isAhaPathwayMissing ? "AHA pathway required" : isAhaAccessBlocked ? `${programType?.toUpperCase() ?? "AHA"} access paused` : "Content Not Found"}</h2>
        <p className="text-muted-foreground mb-6 max-w-md">
          {isAhaAccessBlocked
            ? ahaDetailsError?.message ?? "Access is paused. Review the pathway requirements before continuing this course."
            : isAhaCourse && !ahaDetailsLoading && (ahaDetailsHasError || !ahaCourseDetails)
              ? isIlsCourse
                ? "This Institutional Life Support programme could not be loaded. Please return to the programme page and try again."
                : "This Life Support course could not be loaded. Please refresh the page or return to Life Support Courses and try again."
              : "This course is not yet available in the interactive format."}
        </p>
        {isAhaAccessBlocked ? (
          <div className="flex flex-wrap justify-center gap-2">
            {ahaAccessErrorMessage.startsWith("IERP") ? (
              <Button asChild className="bg-primary text-primary-foreground"><Link href="/programs/ierp/enroll">Open IERP enrollment</Link></Button>
            ) : ahaAccessErrorMessage.startsWith("NERP") ? (
              <Button asChild className="bg-primary text-primary-foreground"><Link href="/programs/nerp-acls">Open NERP pathway</Link></Button>
            ) : ahaAccessErrorMessage.startsWith("ILSP") ? (
              <Button asChild className="bg-primary text-primary-foreground"><Link href="/training/institutional-life-support">Open ILSP pathway</Link></Button>
            ) : (
              <Button asChild className="bg-primary text-primary-foreground">
                <Link href={`/enroll?courseId=${encodeURIComponent(programType ?? "bls")}`}>
                  Pay for {programType === "acls" ? "ACLS" : "BLS"} independently
                </Link>
              </Button>
            )}
          </div>
        ) : (
          <Button onClick={() => navigate(coursesHubPath)}>Go Back</Button>
        )}
      </div>
    );
  }

  // ── Completion View ────────────────────────────────────────────────────────
  const showAhaCompletionHub = isCompletedAhaCourse && !isReviewModeRequested;
  if (completeCourse.isSuccess || markAhaCognitive.isSuccess || markIlsCognitive.isSuccess || showAhaCompletionHub) {
    const submitFeedbackAndDownload = () => {
      if (!feedbackGate) return;
      if (feedbackRating === 0) { toast.error('Please select a star rating.'); return; }
      if (feedbackText.trim().length < 10) { toast.error('Please write at least 10 characters of feedback.'); return; }
      submitFeedbackMutation.mutate(
        {
          certificateId: feedbackGate.certificateId,
          rating: feedbackRating,
          improvements: feedbackText,
        },
        {
          onSuccess: (result) => {
            if (result.success) {
              const certNum = feedbackGate.certNumber;
              setFeedbackGate(null);
              handleDownload(certNum);
            } else {
              toast.error((result as any).error || 'Failed to submit feedback. Please try again.');
            }
          },
          onError: (e) => toast.error(e.message || 'Failed to submit feedback.'),
        }
      );
    };

    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        {feedbackGate ? (
          <Card className="max-w-md w-full shadow-xl border-none">
            <CardContent className="pt-10 pb-8 px-8">
              <h2 className="text-xl font-bold text-slate-900 mb-2 text-center">One quick step before your certificate</h2>
              <p className="text-slate-500 text-sm mb-6 text-center">Your feedback helps us improve clinical education for providers across Africa.</p>
              <div className="mb-4">
                <p className="text-sm font-semibold text-slate-700 mb-2">How would you rate this course?</p>
                <div className="flex gap-2 justify-center">
                  {[1,2,3,4,5].map(n => (
                    <button key={n} onClick={() => setFeedbackRating(n)}
                      className={`w-10 h-10 rounded-full border-2 font-bold text-sm transition-all ${
                        feedbackRating >= n ? 'bg-yellow-400 border-yellow-400 text-white' : 'border-slate-200 text-slate-400 hover:border-yellow-300'
                      }`}>{n}★</button>
                  ))}
                </div>
              </div>
              <div className="mb-6">
                <p className="text-sm font-semibold text-slate-700 mb-2">What could be improved?</p>
                <textarea
                  className="w-full border border-slate-200 rounded-lg p-3 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-primary"
                  rows={4}
                  placeholder="Share your thoughts on the content, clarity, or clinical relevance..."
                  value={feedbackText}
                  onChange={e => setFeedbackText(e.target.value)}
                />
              </div>
              <Button className="w-full py-4 font-bold" onClick={submitFeedbackAndDownload} disabled={submitFeedbackMutation.isPending || downloadCert.isPending}>
                {(submitFeedbackMutation.isPending || downloadCert.isPending) ? <Loader2 className="w-5 h-5 animate-spin mr-2" /> : <Download className="w-5 h-5 mr-2" />}
                Submit & Download Certificate
              </Button>
            </CardContent>
          </Card>
        ) : (
          <Card className="max-w-md w-full shadow-xl border-none">
            <CardContent className="pt-10 pb-8 px-8 text-center">
              <div className="w-20 h-20 bg-emerald-100 rounded-full flex items-center justify-center mx-auto mb-6">
                <Award className="w-10 h-10 text-emerald-600" />
              </div>
              <h2 className="text-2xl font-bold text-slate-900 mb-2">{isIlsCourse ? "Learning complete" : "Course Completed!"}</h2>
              <p className="text-slate-600 mb-8">
                {isIlsCourse
                  ? <>You passed the cognitive requirements for <strong>{dbCourse.title}</strong>. Complete the approved practical assessment before claiming the Paeds Resus competency certificate.</>
                  : isIerpBlsCompletion
                    ? <>You have completed the IERP BLS cognitive refresh. ACLS is the next learning step and will open automatically in a moment.</>
                    : isIerpAclsCompletion
                      ? <>You have completed the IERP ACLS cognitive learning. Upload your two AHA certificates next to unlock IERP online simulations.</>
                      : showAhaCompletionHub
                        ? <>You have already completed the cognitive requirements for <strong>{dbCourse.title}</strong>. You can download your certificate or review any part of the course without changing your completion record.</>
                        : <>Congratulations! You have successfully completed <strong>{dbCourse.title}</strong>.</>}
              </p>
              {issuedCertNumber && (
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 mb-8">
                  <p className="text-xs text-slate-500 uppercase tracking-wider font-semibold mb-1">Certificate Number</p>
                  <p className="text-lg font-mono font-bold text-primary">{issuedCertNumber}</p>
                </div>
              )}
              <div className="flex flex-col gap-3">
                {isIerpBlsCompletion && (
                  <Button
                    className="w-full py-6 bg-indigo-700 hover:bg-indigo-800 text-white font-bold"
                    onClick={() => navigate(ierpAclsContinuationRoute)}
                  >
                    Continue to ACLS cognitive learning
                    <ChevronRight className="ml-2 h-5 w-5" />
                  </Button>
                )}
                {isIerpAclsCompletion && (
                  <Button
                    className="w-full py-6 bg-indigo-700 hover:bg-indigo-800 text-white font-bold"
                    onClick={() => navigate(getIerpPhase1EvidenceRoute())}
                  >
                    Continue to IERP Phase 1 evidence
                    <ChevronRight className="ml-2 h-5 w-5" />
                  </Button>
                )}
                {isIlsCourse && !issuedCertNumber && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-left text-sm text-amber-950">
                    <strong>Practical assessment required.</strong> Your online learning is recorded. Attend an approved Paeds Resus practical session and ask the instructor to sign off your skills; the certificate will then become available in your certificate records.
                  </div>
                )}
                {issuedCertNumber && (
                  <>
                    <Button
                      type="button"
                      aria-label={`Download Paeds Resus ${dbCourse.title} certificate`}
                      className="w-full min-h-14 whitespace-normal px-4 py-4 text-center leading-tight bg-emerald-600 hover:bg-emerald-700 text-white font-bold flex items-center justify-center gap-2"
                      onClick={() => handleDownload(issuedCertNumber)}
                      disabled={downloadCert.isPending}
                    >
                      {downloadCert.isPending ? <Loader2 className="w-5 h-5 shrink-0 animate-spin" /> : <Download className="w-5 h-5 shrink-0" />}
                      <span>{downloadCert.isPending ? "Preparing certificate…" : "Download certificate"}</span>
                    </Button>
                    <p className="text-xs text-slate-500">
                      You can download it later from <strong>Certificates &amp; Records</strong> if you leave this page now.
                    </p>
                  </>
                )}
                {isAhaCourse && (ahaProgramForUi === "acls" || ahaProgramForUi === "pals") && !isIerpAclsCompletion && (
                  <Button
                    className="w-full py-6 bg-indigo-700 hover:bg-indigo-800 text-white font-bold"
                    onClick={() => navigate(`/aha-courses#aha-prework-${ahaProgramForUi}`)}
                  >
                    Next: do the AHA prework for {ahaProgramForUi.toUpperCase()} (Phase 1)
                  </Button>
                )}
                {isAhaCourse && ahaProgramForUi && ahaProgramForUi !== "acls" && ahaProgramForUi !== "pals" && (
                  <Button
                    className="w-full py-6 bg-violet-600 hover:bg-violet-700 text-white font-bold"
                    onClick={() => navigate(`/simulation-hub?pathway=${encodeURIComponent(ahaProgramForUi)}&view=missions`)}
                  >
                    Continue to {ahaProgramForUi.toUpperCase()} simulations
                  </Button>
                )}
                {/* Review Course — re-enters the player from module 1 in review mode */}
                <Button
                  variant="outline"
                  className="w-full py-6 border-primary/40 text-primary font-semibold hover:bg-primary/5"
                  onClick={() => {
                    // Reset local state so the player starts fresh from module 1
                    setCurrentModuleIndex(0);
                    setCurrentSectionIndex(0);
                    setShowFormativeQuiz(false);
                    setShowSummativeExam(false);
                    setShowCertificateReady(false);
                    setHasResumed(false);
                    // Re-enter through the stable AHA program slug and preserve the
                    // enrollment context. A bare numeric URL loses programType and
                    // makes the completed-course review loader unable to resolve the
                    // canonical catalog row.
                    const reviewSegment = isAhaCourse && ahaProgramForUi ? ahaProgramForUi : slug;
                    const reviewParams = new URLSearchParams({ review: "true" });
                    if (isAhaCourse && ahaProgramForUi) {
                      reviewParams.set("programType", ahaProgramForUi);
                      if ((enrollment as { id?: number } | undefined)?.id) {
                        reviewParams.set("enrollmentId", String((enrollment as { id: number }).id));
                      }
                    }
                    navigate(`/micro-course/${reviewSegment}?${reviewParams.toString()}`);
                  }}
                >
                  <BookOpen className="w-5 h-5 mr-2" />
                  Review Course Content
                </Button>
                <Button 
                  variant="outline"
                  className="w-full py-6 border-slate-200 text-slate-700 font-semibold"
                  onClick={() => navigate("/certificates")}
                >
                  View My Certificates
                </Button>
                <Button 
                  variant="ghost"
                  className="w-full py-4 text-slate-500 font-medium"
                  onClick={() => navigate(coursesHubPath)}
                >
                  {coursesHubReturnLabel}
                </Button>
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    );
  }

  const currentModule = modules[currentModuleIndex];
  const currentSection = sections[currentSectionIndex];
  const isFinalExamModule = isSummativeExamActive;

  return (
    <div className="min-h-screen bg-slate-50 pb-20">
      {/* Header */}
      <div className="bg-white border-b border-slate-200 sticky top-0 z-40">
        <div className="max-w-5xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Button
              variant="ghost"
              size="icon"
              onClick={handleHeaderBack}
              aria-label={
                showCertificateReady || showSummativeExam || showDiagnosticQuiz || showFormativeQuiz || canGoBackInContent
                  ? "Go to previous section or module"
                  : coursesHubReturnLabel
              }
              title={
                showCertificateReady || showSummativeExam || showDiagnosticQuiz || showFormativeQuiz || canGoBackInContent
                  ? "Previous section or module"
                  : coursesHubReturnLabel
              }
            >
              <ArrowLeft className="w-5 h-5" />
            </Button>
            <div>
              <h1 className="font-bold text-slate-900 line-clamp-1">{dbCourse.title}</h1>
              <div className="flex items-center gap-2 mt-0.5">
                <Badge variant="secondary" className="text-[10px] h-4 px-1.5 uppercase font-bold tracking-wider">
                  {!isAhaCourse && microCourseRow?.level
                    ? microCourseTrackLabel(microCourseRow.level as MicroCourseTier)
                    : dbCourse.level}
                </Badge>
                {isReviewMode && (
                  <Badge className="text-[10px] h-4 px-1.5 bg-emerald-500 text-white border-none">Review Mode</Badge>
                )}
                {(isUsingOfflineCourse || isUsingOfflineModule) && (
                  <Badge variant="outline" className="text-[10px] h-4 px-1.5 border-amber-300 text-amber-700">{offlineCourseFreshness === "stale" || offlineModuleFreshness === "stale" ? "Stale offline copy" : "Offline copy"}</Badge>
                )}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {isAuthenticated && modules.length > 0 && (
              <Button type="button" size="sm" variant="outline" onClick={() => void downloadCourseOffline()} disabled={!isOnline || isDownloadingOffline} className="h-8 whitespace-nowrap bg-white text-xs">
                <Download className="mr-1.5 h-3.5 w-3.5" />
                <span className="hidden sm:inline">{isDownloadingOffline ? `Saving ${offlineDownloadProgress}%` : "Save offline"}</span>
                <span className="sm:hidden">{isDownloadingOffline ? `${offlineDownloadProgress}%` : "Offline"}</span>
              </Button>
            )}
            <div className="hidden md:block">
              <Progress
                value={((currentModuleIndex) / modules.length) * 100}
                className="w-32 h-2"
              />
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-4xl mx-auto px-4 mt-8">
        {ahaProgramForUi && (
          <Alert className="mb-4 border-blue-200 bg-blue-50">
            <AlertDescription className="text-sm text-blue-900">
              <strong>AHA 2025 curriculum</strong> — separate from the Paeds Resus Fellowship. This path issues AHA-aligned cognitive certificates, not Fellowship micro-course credit.
            </AlertDescription>
          </Alert>
        )}
        {!isAhaCourse && (
          <Alert className="mb-4 border-amber-200 bg-amber-50">
            <AlertDescription className="text-sm text-amber-950">
              <strong>Paeds Resus Fellowship</strong> — not AHA certification. ResusGPS supports emergency steps; complete the Foundational course in each condition pair for full teaching depth.
            </AlertDescription>
          </Alert>
        )}
        {!isAhaCourse && modules.length > 0 && modules.length < 2 && (
          <Alert className="mb-4 border-slate-300 bg-slate-50">
            <AlertDescription className="text-sm text-slate-800">
              Foundation module — not a substitute for advanced training. Enroll in the Advanced track when the Foundational course is complete.
            </AlertDescription>
          </Alert>
        )}
        {ahaProgramForUi && (
          <div className="mb-6 rounded-lg border border-border bg-white p-4 shadow-sm space-y-3">
            <AhaCertificationPath
              cognitiveComplete={ahaCertState.cognitiveComplete}
              practicalSignedOff={ahaCertState.practicalSignedOff}
              certificateIssued={ahaCertState.certificateIssued}
            />
            <p className="text-xs text-muted-foreground">
              <Link href={examPolicyHref("aha")} className="text-primary underline-offset-2 hover:underline">
                How assessments work
              </Link>
              {" "}
              — diagnostic baseline first, then modules; summative pass 80%, 3 attempts, 24h between retries.
            </p>
          </div>
        )}
        {!isAhaCourse && (
          <p className="mb-4 text-xs text-muted-foreground">
            <Link href={examPolicyHref("fellowship")} className="text-primary underline-offset-2 hover:underline">
              Assessment policy
            </Link>
            {" "}
            — diagnostic, formatives, and summative rules.
          </p>
        )}

        {/* Step-by-Step Navigation */}
        <div className="flex items-center gap-2 mb-6 overflow-x-auto pb-2 no-scrollbar">
          {modules.map((m: CourseModuleRow, idx: number) => (
            <div key={m.id} className="flex items-center">
              <button
                onClick={() => {
                  const diagnosticBlocksModules =
                    !!examState?.diagnosticRequired && !examState?.diagnosticCompleted;
                  if (
                    (idx <= maxReachedModuleIndex || isReviewMode) &&
                    !(diagnosticBlocksModules && idx > 0)
                  ) {
                    setCurrentModuleIndex(idx);
                    setCurrentSectionIndex(0);
                    setShowFormativeQuiz(false);
                    setShowSummativeExam(false);
                    setShowCapstoneSim(false);
                    setShowCertificateReady(false);
                    setCapstoneInProgress(false);
                    localStorage.removeItem(`capstone-in-progress-${slug}`);
                  }
                }}
                className={cn(
                  "flex items-center justify-center w-8 h-8 rounded-full text-xs font-bold transition-all",
                  idx === currentModuleIndex && !showCapstoneSim && !showSummativeExam && !showCertificateReady
                    ? "bg-primary text-white ring-4 ring-primary/20" 
                    : idx < currentModuleIndex || idx <= maxReachedModuleIndex
                      ? "bg-emerald-100 text-emerald-700"
                      : "bg-slate-200 text-slate-500 cursor-not-allowed"
                )}
              >
                {idx < currentModuleIndex ? <CheckCircle2 className="w-4 h-4" /> : idx + 1}
              </button>
              <div className={cn(
                "w-4 h-0.5 mx-1",
                idx < currentModuleIndex ? "bg-emerald-200" : "bg-slate-200"
              )} />
            </div>
          ))}
          
	          {/* Capstone Simulation Step (Module 10 for AHA courses) */}
		          {(examState?.capstoneRequired || (isAhaCourse && ["acls", "bls", "nrp", "heartsaver"].includes(programType ?? ""))) && (
		            <div className="flex items-center">
		              <button
		                onClick={() => {
		                  // Journey Enforcement: Only allow Capstone if all cognitive modules are completed
			                  const allCognitiveCompleted = modules.every((m) => {
			                    const modStatus = (examState as any)?.moduleStatus?.find((s: any) => s.moduleId === m.id);
			                    return modStatus?.completed;
			                  });

		                  if (isReviewMode || examState?.capstonePassed || allCognitiveCompleted) {
		                    setShowCapstoneSim(true);
		                    setShowSummativeExam(false);
		                    setShowCertificateReady(false);
		                    setShowFormativeQuiz(false);
		                  } else {
		                    toast.error("Please complete all preceding modules before starting the simulation.");
		                  }
		                }}
		                className={cn(
		                  "flex items-center justify-center w-8 h-8 rounded-full text-xs font-bold transition-all",
		                  showCapstoneSim
		                    ? "bg-primary text-white ring-4 ring-primary/20" 
		                    : examState?.capstonePassed
		                      ? "bg-emerald-100 text-emerald-700"
			                      : (modules.every((m) => (examState as any)?.moduleStatus?.find((s: any) => s.moduleId === m.id)?.completed)) || isReviewMode
		                        ? "bg-slate-100 text-slate-600"
		                        : "bg-slate-200 text-slate-400 cursor-not-allowed"
		                )}
		              >
		                {examState?.capstonePassed ? <CheckCircle2 className="w-4 h-4" /> : modules.length + 1}
		              </button>
		              <div className={cn(
		                "w-4 h-0.5 mx-1",
		                examState?.capstonePassed ? "bg-emerald-200" : "bg-slate-200"
		              )} />
		            </div>
		          )}

	          {/* Fellowship simulation step (pillar microcourses) */}
	          {examState?.fellowshipSimRequired && microCourseRow && !isAhaCourse && (
	            <div className="flex items-center">
	              <button
	                onClick={() => {
	                  const allCognitiveCompleted = modules.every((m) => {
	                    const modStatus = (examState as any)?.moduleStatus?.find((s: any) => s.moduleId === m.id);
	                    return modStatus?.completed;
	                  });
	                  if (isReviewMode || examState?.fellowshipSimPassed || allCognitiveCompleted) {
	                    setShowFellowshipSim(true);
	                    setShowSummativeExam(false);
	                    setShowCertificateReady(false);
	                    setShowFormativeQuiz(false);
	                    setShowCapstoneSim(false);
	                  } else {
	                    toast.error("Please complete all preceding modules before starting the simulation.");
	                  }
	                }}
	                className={cn(
	                  "flex items-center justify-center w-8 h-8 rounded-full text-xs font-bold transition-all",
	                  showFellowshipSim
	                    ? "bg-primary text-white ring-4 ring-primary/20"
	                    : examState?.fellowshipSimPassed
	                      ? "bg-emerald-100 text-emerald-700"
	                      : (modules.every((m) => (examState as any)?.moduleStatus?.find((s: any) => s.moduleId === m.id)?.completed)) || isReviewMode
	                        ? "bg-slate-100 text-slate-600"
	                        : "bg-slate-200 text-slate-400 cursor-not-allowed"
	                )}
	              >
	                {examState?.fellowshipSimPassed ? <CheckCircle2 className="w-4 h-4" /> : modules.length + 1}
	              </button>
	              <div
	                className={cn(
	                  "w-4 h-0.5 mx-1",
	                  examState?.fellowshipSimPassed ? "bg-emerald-200" : "bg-slate-200"
	                )}
	              />
	            </div>
	          )}

	          <button 
                onClick={() => {
                  if (examState?.capstoneRequired && !examState?.capstonePassed && !isReviewMode) {
                    toast.error("Please complete the Capstone Simulation before starting the final exam.");
                    return;
                  }
                  if (examState?.fellowshipSimRequired && !examState?.fellowshipSimPassed && !isReviewMode) {
                    toast.error("Please complete the fellowship simulation before starting the final exam.");
                    return;
                  }
                  if (summativeNavUnlocked) {
                    setShowSummativeExam(true);
                    setShowCapstoneSim(false);
                    setShowFellowshipSim(false);
                    setShowFormativeQuiz(false);
                    setShowCertificateReady(false);
                  }
                }}
	            className={cn(
	              "flex items-center justify-center w-8 h-8 rounded-full text-xs font-bold transition-all",
	              showSummativeExam || showCertificateReady
	                ? "bg-primary text-white ring-4 ring-primary/20" 
	                : summativeNavUnlocked
	                  ? "bg-slate-100 text-slate-600"
	                  : "bg-slate-200 text-slate-400 cursor-not-allowed"
	            )}
	          >
	            <GraduationCap className="w-4 h-4" />
	          </button>
        </div>

        {/* Content Area */}
        {showCertificateReady ? (
          <SummativeQuizView 
            course={dbCourse}
            quiz={summativeQuiz}
            onComplete={handleFinalSubmit}
            isPending={completeCourse.isPending || markAhaCognitive.isPending || markIlsCognitive.isPending}
            isAhaCourse={isAhaCourse}
            ahaProgramType={ahaProgramForUi}
          />
        ) : showCapstoneSim ? (
          <UniversalCapstone
            programType={programType as any}
            onPhaseAttempt={(attempt) => {
              if (enrollment?.id) recordCapstoneStepAttemptMutation.mutate({ enrollmentId: enrollment.id, ...attempt });
            }}
            onComplete={(score, passed) => {
              if (passed) {
                recordCapstoneMutation.mutate({
                  enrollmentId: enrollment!.id,
                  score,
                }, {
                  onSuccess: () => {
                    setShowCapstoneSim(false);
                    setCapstoneInProgress(false);
                    localStorage.removeItem(`capstone-in-progress-${slug}`);
                    setShowSummativeExam(true);
                    setQuizAnswers({});
                    setQuizSubmitted(false);
                    setQuizScore(null);
                    void utils.learning.getMicroCourseExamState.invalidate();
                    window.scrollTo(0, 0);
                  }
                });
              } else {
                toast.error(`Simulation failed with score ${score}%. You need 50% to pass.`);
              }
            }}
            onClose={() => {
              setShowCapstoneSim(false);
              setCapstoneInProgress(false);
              localStorage.removeItem(`capstone-in-progress-${slug}`);
              setCurrentModuleIndex(Math.max(0, modules.length - 1));
              setBackToLastSectionOfModule(true);
            }}
                              />
        ) : showFellowshipSim && dbCourse && microCourseRow ? (
          <FellowshipSimulation
            courseId={microCourseRow.courseId}
            level={microCourseRow.level as "foundational" | "advanced"}
            reviewMode={!!examState?.fellowshipSimPassed}
            isSaving={completeFellowshipSimulation.isPending}
            onComplete={(opts) => void handleFellowshipSimComplete(opts)}
          />
        ) : showDiagnosticQuiz && firstModuleContentLoading ? (
            <Card className="border-none shadow-xl overflow-hidden">
              <CardContent className="p-8 flex items-center justify-center gap-3 text-muted-foreground">
                <Loader2 className="w-5 h-5 animate-spin" />
                Loading diagnostic baseline...
              </CardContent>
            </Card>
        ) : showDiagnosticQuiz && !diagnosticQuiz ? (
            <Card className="border-none shadow-xl overflow-hidden">
              <CardHeader className="bg-amber-50 border-b border-amber-100 p-8">
                <CardTitle className="text-2xl font-bold text-amber-950">Diagnostic baseline unavailable</CardTitle>
              </CardHeader>
              <CardContent className="p-8 space-y-4 text-amber-950">
                <p>The diagnostic baseline could not be loaded safely. No module quiz will be submitted under the diagnostic label.</p>
                <p className="text-sm text-amber-800">Refresh the page. If this persists, contact support before continuing.</p>
              </CardContent>
            </Card>
        ) : showDiagnosticQuiz || showFormativeQuiz || showSummativeExam ? (
            <FormativeQuizView 
            moduleTitle={
              showDiagnosticQuiz
                ? "Diagnostic baseline"
                : showSummativeExam
                  ? "Summative knowledge check"
                  : (currentModule?.title ?? "")
            }
            quiz={displayQuiz}
            answers={quizAnswers}
            setAnswers={setQuizAnswers}
            onSubmit={handleQuizSubmit}
            submitted={quizSubmitted}
            score={quizScore}
            questionResults={quizQuestionResults}
            onNext={() => {
              if (showDiagnosticQuiz) {
                setShowDiagnosticQuiz(false);
                resetQuizState();
                void utils.learning.getMicroCourseExamState.invalidate();
                return;
              }
              if (showSummativeExam || isSummativeExamActive) {
                setShowSummativeExam(false);
                setShowCertificateReady(true);
                resetQuizState();
                void utils.learning.getMicroCourseExamState.invalidate();
                return;
              }
              if (showCapstoneSim) {
                setShowCapstoneSim(false);
                setShowSummativeExam(true);
                resetQuizState();
                return;
              }
              handleModuleTransition();
            }}
            onRetry={() => {
              setQuizAnswers({});
              setQuizSubmitted(false);
              setQuizScore(null);
              setQuizQuestionResults({});
              if (showSummativeExam || isSummativeExamActive) {
                setSummativeShuffleSeed(Date.now());
              } else if (showDiagnosticQuiz || showFormativeQuiz) {
                setQuizOptionShuffleSeed(Date.now());
              }
            }}
            isPending={submitQuizMutation.isPending}
            isEnsuring={ensureAhaEnrollmentMutation.isPending || ensureMicroEnrollment.isPending}
            isFinalExam={isFinalExamModule}
            isDiagnostic={showDiagnosticQuiz}
            summativeRetryBlocked={
              !!examState &&
              !examState.canRetrySummative &&
              !examState.summativePassed &&
              isSummativeExamActive
            }
            summativeBlockKind={
              (examState?.summativeBlockKind ?? "none") as SummativeBlockKind
            }
            summativeAttempts={examState?.summativeAttempts ?? 0}
            summativeMaxAttempts={examState?.summativeMaxAttempts ?? 3}
            retryAvailableAt={examState?.retryAvailableAt ?? null}
            isAhaCourse={isAhaCourse}
          />
        ) : (
          <div className="space-y-6">
            <Card className="border-none shadow-sm overflow-hidden">
              <CardHeader className="bg-white border-b border-slate-100 py-6">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[10px] font-bold text-primary uppercase tracking-widest">
                    Module {currentModuleIndex + 1} • Section {currentSectionIndex + 1} of {sections.length || 1}
                  </span>
                  {sections.length > 1 && (
                    <div className="flex gap-1">
                      {sections.map((_: unknown, i: number) => (
                        <div 
                          key={i} 
                          className={cn(
                            "h-1 w-4 rounded-full transition-all",
                            i === currentSectionIndex ? "bg-primary w-8" : i < currentSectionIndex ? "bg-emerald-400" : "bg-slate-200"
                          )} 
                        />
                      ))}
                    </div>
                  )}
                </div>
                                  <CardTitle className="text-2xl font-bold text-slate-900">
                  {currentSection?.title || currentModule?.title}
                </CardTitle>
                {isUsingOfflineModule && (
                  <p className="mt-2 text-xs font-medium text-amber-700" role="status">
                    {offlineModuleFreshness === "stale" ? "Stale offline copy shown · refresh this course when online. " : "Offline copy shown · "}Course content is not being marked complete until the server is reachable.
                  </p>
                )}

              </CardHeader>
              <CardContent className="pt-8 pb-10 px-6 md:px-10">
                {contentLoading && !isUsingOfflineModule ? (
                  <div className="py-20 flex flex-col items-center justify-center">
                    <Loader2 className="w-10 h-10 animate-spin text-primary/30 mb-4" />
                    <p className="text-slate-400 text-sm italic">Loading clinical guidance...</p>
                  </div>
                ) : (
                  <div 
                    className="module-content max-w-none"
                    dangerouslySetInnerHTML={{
                      __html: sanitizeCourseHtml(
                        currentSection?.content || currentModule?.content || ""
                      ),
                    }}
                  />
                )}
              </CardContent>
              <CardFooter className="bg-muted/30 border-t border-border p-6 flex justify-between items-center">
                <Button 
                  variant="ghost" 
                  className="text-muted-foreground font-semibold"
                  onClick={() => goToPreviousStep(false)}
                  disabled={!canGoBackInContent}
                >
                  <ChevronLeft className="w-4 h-4 mr-2" />
                  Previous
                </Button>
                
                <Button 
                  className="px-8 py-6 rounded-xl font-bold text-lg shadow-lg shadow-primary/20 transition-all active:scale-95"
                  onClick={handleNextSection}
                >
                  {currentSectionIndex < sections.length - 1 ? (
                    <>Next Section <ChevronRight className="w-5 h-5 ml-2" /></>
                  ) : quizzes.length > 0 ? (
                    <>Knowledge Check <ListChecks className="w-5 h-5 ml-2" /></>
                  ) : (
                    <>Next Module <ChevronRight className="w-5 h-5 ml-2" /></>
                  )}
                </Button>
              </CardFooter>
            </Card>

            {/* Context Helper */}
            <div className="bg-blue-50 dark:bg-blue-950/30 border border-blue-100 dark:border-blue-900/50 rounded-2xl p-6 flex gap-4">
              <div className="bg-blue-500 text-white w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0">
                <GraduationCap className="w-5 h-5" />
              </div>
              <div>
                <h4 className="font-bold text-blue-900 dark:text-blue-200 mb-1">Learning Tip</h4>
                <p className="text-sm text-blue-800/80 dark:text-blue-300/80 leading-relaxed">
                  Focus on the "Clinical Notes" in this section. These contain the high-yield resuscitation parameters 
                  required for the fellowship examination and real-world bedside performance.
                </p>
              </div>
            </div>
          </div>
        )}
      </div>

      <ClinicalContentSafetyFooter
        surfaceId={slug ?? ""}
        surface={isAhaCourse ? "aha_player" : "fellowship_player"}
        moduleId={currentModuleId ?? undefined}
        feedbackContext={{
          courseTitle: catalogTitleBySlug[slug ?? ""] ?? courseDetails?.title ?? ahaCourseDetails?.title,
          moduleIndex: currentModuleIndex,
          moduleTitle: currentModule?.title,
          quizType: showSummativeExam
            ? "summative"
            : showFormativeQuiz
              ? "formative"
              : showDiagnosticQuiz
                ? "diagnostic"
                : showFellowshipSim
                  ? "fellowship_sim"
                  : showCapstoneSim
                    ? "capstone"
                    : undefined,
          simulationSlug: showFellowshipSim ? slug ?? undefined : showCapstoneSim ? `${slug}-capstone` : undefined,
          ahaCourseId: isAhaCourse && numericCourseId ? String(numericCourseId) : undefined,
        }}
        className="max-w-4xl mx-auto"
      />
    </div>
  );
}

// ── Sub-Components ───────────────────────────────────────────────────────────

function FormativeQuizView({ 
  moduleTitle, quiz, answers, setAnswers, onSubmit, 
  submitted, score, questionResults, onNext, onRetry, isPending, isEnsuring, isFinalExam,
  isDiagnostic, summativeRetryBlocked, summativeBlockKind, summativeAttempts, summativeMaxAttempts,
  retryAvailableAt, isAhaCourse,
}: any) {
  if (!quiz) return null;

  const passThreshold = isDiagnostic ? 0 : quiz.passingScore;
  const displayScore = typeof score === "number" ? score : null;
  const useServerResults = submitted && Object.keys(questionResults ?? {}).length > 0;

  const showSummativeBlocked =
    isFinalExam && summativeRetryBlocked && summativeBlockKind && summativeBlockKind !== "none";

  return (
    <div className="space-y-4">
      {showSummativeBlocked && (
        <SummativeRetryBlockedBanner
          attempts={summativeAttempts ?? 0}
          maxAttempts={summativeMaxAttempts ?? 3}
          blockKind={summativeBlockKind}
          retryAvailableAt={retryAvailableAt}
        />
      )}
    <Card className="border-none shadow-xl overflow-hidden animate-in fade-in slide-in-from-bottom-4 duration-500">
      <CardHeader className={isFinalExam ? "bg-gradient-to-br from-slate-800 to-slate-900 text-white p-8" : "bg-primary text-primary-foreground p-8"}>
        <div className="flex items-center gap-2 mb-2 opacity-80">
          {isFinalExam ? <Award className="w-5 h-5" /> : <ListChecks className="w-5 h-5" />}
          <span className="text-xs font-bold uppercase tracking-widest">
            {isDiagnostic ? "Diagnostic baseline" : isFinalExam ? "Summative exam" : "Knowledge Check"}
          </span>
        </div>
        <CardTitle className="text-2xl font-bold flex items-center gap-2">
          <span>{isDiagnostic ? "Before you start" : isFinalExam ? "Summative knowledge check" : `Review: ${moduleTitle}`}</span>
          {isDiagnostic && (
            <Link
              href={examPolicyHref(isAhaCourse ? "aha" : "fellowship")}
              className="inline-flex rounded-full p-1 text-white/70 hover:text-white hover:bg-white/10 transition-colors"
              title="How assessments work"
              aria-label="How assessments work — read assessment policy"
            >
              <HelpCircle className="w-5 h-5" />
            </Link>
          )}
        </CardTitle>
        <p className="text-white/70 text-sm mt-2">
          {isDiagnostic
            ? "No pass mark — establishes your baseline. You cannot retake this diagnostic."
            : isFinalExam
            ? `Same topics as taught, shuffled. Score ≥${quiz.passingScore}% required. Up to 2 retries after 24 hours between attempts.`
            : `Test your understanding of the concepts covered in this module. Passing score: `
          }
          {!isFinalExam && !isDiagnostic && <span className="text-white font-bold">{quiz.passingScore}%</span>}
        </p>
        {isFinalExam && (
          <p className="text-white/60 text-xs mt-3">
            <Link
              href={examPolicyHref(isAhaCourse ? "aha" : "fellowship")}
              className="underline underline-offset-2 hover:text-white"
            >
              View assessment policy
            </Link>
          </p>
        )}
        {isFinalExam && (
          <div className="flex items-center gap-4 mt-4">
            <div className="bg-white/10 rounded-xl px-4 py-2 text-center">
              <p className="text-2xl font-black">{quiz.questions.length}</p>
              <p className="text-xs font-bold uppercase tracking-widest opacity-70">Questions</p>
            </div>
            <div className="bg-white/10 rounded-xl px-4 py-2 text-center">
              <p className="text-2xl font-black">{quiz.passingScore}%</p>
              <p className="text-xs font-bold uppercase tracking-widest opacity-70">To Pass</p>
            </div>
          </div>
        )}
      </CardHeader>
      <CardContent className="p-8 space-y-10">
        {quiz.questions.map((q: any, idx: number) => {
          const answerKey = q.id ?? idx;
          const serverResult = questionResults?.[q.id];
          const resolvedCorrect = useServerResults
            ? serverResult?.correctOption
            : (() => {
                try {
                  const p =
                    typeof q.correctAnswer === "string"
                      ? JSON.parse(q.correctAnswer)
                      : q.correctAnswer;
                  return typeof p === "string" ? p : String(p);
                } catch {
                  return typeof q.correctAnswer === "string"
                    ? q.correctAnswer
                    : String(q.correctAnswer ?? "");
                }
              })();
          const userAnswer = answers[answerKey] ?? "";

          return (
          <div key={q.id ?? idx} className="space-y-4">
            <div className="flex gap-4">
              <span className="flex-shrink-0 w-8 h-8 bg-muted rounded-lg flex items-center justify-center font-bold text-muted-foreground text-sm">
                {idx + 1}
              </span>
              <h3 className="text-lg font-semibold text-foreground leading-snug">{q.question}</h3>
            </div>
            <div className="grid gap-3 ml-12">
              {q.options.map((option: string) => {
                const isSelected = userAnswer === option;
                const isCorrect =
                  submitted &&
                  !!resolvedCorrect &&
                  (useServerResults
                    ? serverResult?.correct && isSelected
                    : option === resolvedCorrect);
                const isWrong =
                  submitted &&
                  isSelected &&
                  (useServerResults
                    ? serverResult != null && !serverResult.correct
                    : !!resolvedCorrect && option !== resolvedCorrect);
                const showCorrectOption =
                  submitted &&
                  useServerResults &&
                  serverResult &&
                  !serverResult.correct &&
                  option === serverResult.correctOption;

                return (
                  <button
                    key={option}
                    disabled={submitted}
                    onClick={() => setAnswers({ ...answers, [answerKey]: option })}
                    className={cn(
                      "text-left p-4 rounded-xl border-2 transition-all flex items-center justify-between group",
                      isSelected && !submitted ? "border-primary bg-primary/5 text-primary" : "border-border hover:border-muted-foreground/30",
                      isCorrect || showCorrectOption
                        ? "border-emerald-500 bg-emerald-50 text-emerald-700"
                        : "",
                      isWrong ? "border-red-500 bg-red-50 text-red-700" : ""
                    )}
                  >
                    <span className="font-medium">{option}</span>
                    {isCorrect && <CheckCircle2 className="w-5 h-5 text-emerald-600" />}
                    {isWrong && <AlertCircle className="w-5 h-5 text-red-600" />}
                  </button>
                );
              })}
            </div>
            {submitted && (questionResults?.[q.id]?.explanation ?? (useServerResults ? null : q.explanation)) && (
              <div className="ml-12 p-4 bg-muted rounded-xl text-sm text-muted-foreground italic border-l-4 border-border">
                <strong>Rationale:</strong>{" "}
                {questionResults?.[q.id]?.explanation ?? q.explanation}
              </div>
            )}
            {submitted && (questionResults?.[q.id]?.explanation ?? (useServerResults ? null : q.explanation)) && (
              <QuizGuideCard
                question={q.question}
                options={q.options}
                correctOption={resolvedCorrect || ""}
                userAnswer={userAnswer}
                explanation={questionResults?.[q.id]?.explanation ?? q.explanation ?? ""}
                className="ml-12"
              />
            )}
          </div>
        );})}
      </CardContent>
      <CardFooter className="p-8 bg-muted/30 border-t border-border flex flex-col gap-6">
        {!submitted ? (
          <Button 
            className="w-full py-8 rounded-2xl font-bold text-xl shadow-xl shadow-primary/20"
            disabled={
              (isFinalExam && summativeRetryBlocked) ||
              quiz.questions.filter((q: any, idx: number) => {
                const key = q.id ?? idx;
                return answers[key] != null && answers[key] !== "";
              }).length < quiz.questions.length || isPending || isEnsuring
            }
            onClick={onSubmit}
          >
            {(isPending || isEnsuring) ? <Loader2 className="w-6 h-6 animate-spin mr-2" /> : null}
            {isEnsuring ? 'Setting up...' : 'Submit Answers'}
          </Button>
        ) : displayScore !== null ? (
          <div className="w-full text-center space-y-6">
            <div className={cn(
              "inline-flex flex-col items-center p-6 rounded-2xl border-2",
              displayScore >= passThreshold ? "bg-emerald-50 border-emerald-100 text-emerald-700" : "bg-red-50 border-red-100 text-red-700"
            )}>
              <span className="text-sm font-bold uppercase tracking-widest mb-1">
                {isDiagnostic ? "Baseline recorded" : isFinalExam ? "Summative score" : "Your Score"}
              </span>
              <span className="text-5xl font-black">{displayScore}%</span>
              {isDiagnostic ? (
                <span className="text-sm font-medium mt-2">Thank you — continue to the course modules.</span>
              ) : displayScore >= passThreshold ? (
                <span className="text-sm font-medium mt-2">
                  {isFinalExam
                    ? `Excellent! You've passed the summative exam.`
                    : `Great job! You've mastered this module.`}
                </span>
              ) : isFinalExam && summativeRetryBlocked ? null : (
                <span className="text-sm font-medium mt-2">
                  {isFinalExam
                    ? `You need ${quiz.passingScore}% to pass. Review the material and try again.`
                    : `Keep studying and try again.`}
                </span>
              )}
              {isFinalExam && summativeRetryBlocked && (
                <div className="mt-4 w-full max-w-md">
                  <SummativeRetryBlockedBanner
                    attempts={summativeAttempts ?? 0}
                    maxAttempts={summativeMaxAttempts ?? 3}
                    blockKind={summativeBlockKind ?? "max_attempts"}
                    retryAvailableAt={retryAvailableAt}
                  />
                </div>
              )}
            </div>
            
            {displayScore >= passThreshold || isDiagnostic ? (
              <Button 
                className="w-full py-8 rounded-2xl font-bold text-xl bg-emerald-600 hover:bg-emerald-700"
                onClick={onNext}
              >
                {isDiagnostic ? <>Start course</> : isFinalExam ? <><Award className="w-6 h-6 mr-2" />Continue to certificate</> : <>Continue to Next Module</>}
              </Button>
            ) : (
              <Button 
                variant="outline"
                className="w-full py-8 rounded-2xl font-bold text-xl border-border"
                onClick={onRetry}
                disabled={summativeRetryBlocked}
              >
                {isFinalExam ? 'Retry summative exam' : 'Retry Knowledge Check'}
              </Button>
            )}
          </div>
        ) : (
          <div className="w-full text-center py-4 text-muted-foreground">
            <Loader2 className="w-6 h-6 animate-spin mx-auto mb-2" />
            Calculating your score…
          </div>
        )}
      </CardFooter>
    </Card>
    </div>
  );
}

function SummativeQuizView({
  course,
  quiz,
  onComplete,
  isPending,
  isAhaCourse,
  ahaProgramType,
}: {
  course: { title: string; duration?: number };
  quiz: unknown;
  onComplete: () => void;
  isPending: boolean;
  isAhaCourse: boolean;
  ahaProgramType?: AhaProgramType | null;
}) {
  const completedLabel =
    isAhaCourse && ahaProgramType
      ? formatCognitiveCourseworkDuration(ahaProgramType)
      : `${course.duration ?? 0}m`;
  return (
    <Card className="border-none shadow-2xl overflow-hidden animate-in zoom-in-95 duration-500">
      <div className="bg-gradient-to-br from-emerald-600 to-emerald-800 p-12 text-center text-white relative overflow-hidden">
        <div className="absolute top-0 right-0 p-8 opacity-10">
          <Award className="w-48 h-48 rotate-12" />
        </div>
        <div className="w-20 h-20 bg-white/20 rounded-full flex items-center justify-center mx-auto mb-6">
          <CheckCircle2 className="w-10 h-10 text-white" />
        </div>
        <h2 className="text-3xl font-black mb-2">Final Exam Passed!</h2>
        <p className="text-white/80 max-w-md mx-auto text-base">
          You have successfully completed all modules and passed the final examination for{' '}
          <strong className="text-white">{course.title}</strong>.
        </p>
      </div>
      <CardContent className="p-10 text-center space-y-8">
        <div className="flex justify-center gap-8">
          <div className="text-center bg-slate-100 dark:bg-slate-800 rounded-2xl p-5 min-w-[100px]">
            <p className="text-4xl font-black text-emerald-600">✓</p>
            <p className="text-xs font-bold text-slate-700 dark:text-slate-200 uppercase tracking-widest mt-1">All Modules</p>
          </div>
          <div className="text-center bg-slate-100 dark:bg-slate-800 rounded-2xl p-5 min-w-[100px]">
            <p className="text-4xl font-black text-emerald-600">✓</p>
            <p className="text-xs font-bold text-slate-700 dark:text-slate-200 uppercase tracking-widest mt-1">Final Exam</p>
          </div>
          <div className="text-center bg-slate-100 dark:bg-slate-800 rounded-2xl p-5 min-w-[100px]">
            <p className="text-4xl font-black text-foreground">{completedLabel}</p>
            <p className="text-xs font-bold text-slate-700 dark:text-slate-200 uppercase tracking-widest mt-1">Completed</p>
          </div>
        </div>
        
        <div className="p-6 bg-emerald-50 dark:bg-emerald-950/70 rounded-2xl border border-emerald-200 dark:border-emerald-800">
          <GraduationCap className="w-10 h-10 text-emerald-600 mx-auto mb-3" />
          <h4 className="font-bold text-emerald-950 dark:text-emerald-50 text-lg mb-2">
            Paeds Resus {course.title} Certificate Ready
          </h4>
          <p className="text-sm text-emerald-900 dark:text-emerald-100 leading-relaxed">
            Your Paeds Resus {course.title} Certificate will be issued and available for download immediately.
          </p>
        </div>

        <Button 
          className="w-full py-10 rounded-3xl font-black text-2xl shadow-2xl shadow-emerald-500/30 bg-emerald-600 hover:bg-emerald-700 transition-all hover:scale-[1.02] active:scale-95"
          onClick={onComplete}
          disabled={isPending}
        >
          {isPending ? <Loader2 className="w-8 h-8 animate-spin mr-3" /> : <Award className="w-8 h-8 mr-3" />}
          Issue Paeds Resus {course.title} Certificate
        </Button>
      </CardContent>
    </Card>
  );
}
