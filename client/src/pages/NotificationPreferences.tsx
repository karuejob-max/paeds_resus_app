import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { Link } from "wouter";
import { ArrowLeft, Bell, Mail, MessageSquare, Smartphone } from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { OwnerAlertSettingsCard } from "@/components/OwnerAlertSettingsCard";

type PreferenceKey =
  | "emailNotifications"
  | "smsNotifications"
  | "pushNotifications"
  | "enrollmentAlerts"
  | "paymentAlerts"
  | "certificateAlerts"
  | "courseUpdates"
  | "quizReminders"
  | "achievementNotifications";

const channels: Array<{
  key: PreferenceKey;
  label: string;
  description: string;
  icon: typeof Mail;
}> = [
  {
    key: "emailNotifications",
    label: "Email notifications",
    description: "Account, course, and important platform updates.",
    icon: Mail,
  },
  {
    key: "smsNotifications",
    label: "SMS notifications",
    description: "SMS reminders when a supported workflow needs them.",
    icon: MessageSquare,
  },
  {
    key: "pushNotifications",
    label: "Browser and device notifications",
    description:
      "In-app and configured push alerts. Urgent IERS alerts still follow the operational fallback policy.",
    icon: Smartphone,
  },
];

const categories: Array<{
  key: PreferenceKey;
  label: string;
  description: string;
}> = [
  {
    key: "enrollmentAlerts",
    label: "Enrollment alerts",
    description: "Updates about course enrollment and access.",
  },
  {
    key: "paymentAlerts",
    label: "Payment alerts",
    description: "Payment status and recovery reminders.",
  },
  {
    key: "certificateAlerts",
    label: "Certificate alerts",
    description: "Certificate issue and availability updates.",
  },
  {
    key: "courseUpdates",
    label: "Course updates",
    description: "Learning-path and course-content updates, including the reminder of your next life support step.",
  },
  {
    key: "quizReminders",
    label: "Quiz reminders",
    description: "Reminders related to learning assessments.",
  },
  {
    key: "achievementNotifications",
    label: "Achievement notifications",
    description: "Milestones and progress acknowledgements, including the email when you finish a life support phase.",
  },
];

export default function NotificationPreferences() {
  const { user, loading } = useAuth({ redirectOnUnauthenticated: true });
  const utils = trpc.useUtils();
  const promotionalPreferenceQuery = trpc.promotionalCampaigns.getPreferences.useQuery(undefined, {
    enabled: Boolean(user),
    staleTime: 30_000,
  });
  const updatePromotionalPreference = trpc.promotionalCampaigns.updatePreference.useMutation({
    onSuccess: async () => {
      await utils.promotionalCampaigns.getPreferences.invalidate();
      toast.success("Programme update preference saved.");
    },
    onError: error => toast.error(error.message || "Could not save programme update preference."),
  });
  const preferencesQuery = trpc.notifications.getPreferences.useQuery(
    undefined,
    {
      enabled: Boolean(user),
      staleTime: 30_000,
    }
  );
  const updateMutation = trpc.notifications.updatePreferences.useMutation({
    onSuccess: async () => {
      await utils.notifications.getPreferences.invalidate();
      toast.success("Notification preference saved.");
    },
    onError: error =>
      toast.error(error.message || "Could not save notification preference."),
  });

  if (loading || preferencesQuery.isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-muted-foreground">
        Loading notification preferences…
      </div>
    );
  }

  if (!user) return null;

  const preferences = preferencesQuery.data?.preferences;
  const toggle = (key: PreferenceKey) => {
    if (!preferences || updateMutation.isPending) return;
    updateMutation.mutate({ [key]: !preferences[key] });
  };

  return (
    <div className="min-h-screen bg-muted/30 p-4 md:p-8">
      <div className="mx-auto max-w-3xl space-y-6">
        <div className="flex items-start gap-3">
          <Link href="/account">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Back to Account & security"
            >
              <ArrowLeft className="h-5 w-5" />
            </Button>
          </Link>
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">
              Notification preferences
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Choose how the platform communicates with you. These settings
              belong to your account, not to your professional cadre or
              workplace access.
            </p>
          </div>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Mail className="h-5 w-5 text-primary" /> Optional Paeds Resus programme updates
            </CardTitle>
            <CardDescription>
              From time to time, Paeds Resus may share relevant learning opportunities, programme changes, and offers. This is optional and does not affect your account, clinical tools, institutional access, certificates, or emergency workflows. You can change this choice at any time, and every optional message includes a simple unsubscribe link.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <label className="flex cursor-pointer items-start justify-between gap-4 rounded-lg border p-4">
              <span>
                <span className="block text-sm font-medium">Send me occasional programme updates</span>
                <span className="mt-1 block text-xs text-muted-foreground">We will use your account email only for optional Paeds Resus programme messages. We will not sell your address or use this choice for mandatory account or safety notices.</span>
              </span>
              <input
                type="checkbox"
                checked={promotionalPreferenceQuery.data?.consentStatus === "opted_in"}
                onChange={event => updatePromotionalPreference.mutate({ status: event.target.checked ? "opted_in" : "opted_out", source: "account_settings" })}
                disabled={promotionalPreferenceQuery.isLoading || updatePromotionalPreference.isPending}
                aria-label="Send me occasional Paeds Resus programme updates"
                className="mt-1 h-4 w-4 accent-primary"
              />
            </label>
            <p className="mt-3 text-xs text-muted-foreground">Your current setting: {promotionalPreferenceQuery.data?.consentStatus === "opted_in" ? "updates allowed" : promotionalPreferenceQuery.data?.consentStatus === "opted_out" ? "updates turned off" : "not selected"}.</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Bell className="h-5 w-5 text-primary" /> Delivery channels
            </CardTitle>
            <CardDescription>
              Urgent clinical and IERS safety flows retain their documented
              in-app fallback and are never represented as guaranteed delivery.
            </CardDescription>
          </CardHeader>
          <CardContent className="divide-y">
            {channels.map(({ key, label, description, icon: Icon }) => (
              <label
                key={key}
                className="flex cursor-pointer items-start justify-between gap-4 py-4 first:pt-0 last:pb-0"
              >
                <span className="flex items-start gap-3">
                  <Icon className="mt-0.5 h-5 w-5 text-muted-foreground" />
                  <span>
                    <span className="block text-sm font-medium">{label}</span>
                    <span className="mt-1 block text-xs text-muted-foreground">
                      {description}
                    </span>
                  </span>
                </span>
                <input
                  type="checkbox"
                  checked={Boolean(preferences?.[key])}
                  onChange={() => toggle(key)}
                  aria-label={label}
                  className="mt-1 h-4 w-4 accent-primary"
                />
              </label>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Notification topics</CardTitle>
            <CardDescription>
              Turn off non-urgent topics without losing mandatory safety,
              security, or access notices.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {categories.map(({ key, label, description }) => (
              <div
                key={key}
                className="flex items-start justify-between gap-4 rounded-lg border p-3"
              >
                <div>
                  <Label className="text-sm font-medium">{label}</Label>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {description}
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={Boolean(preferences?.[key])}
                  onChange={() => toggle(key)}
                  aria-label={label}
                  className="mt-1 h-4 w-4 accent-primary"
                />
              </div>
            ))}
          </CardContent>
        </Card>

        {user.role === "admin" && <OwnerAlertSettingsCard />}

        <Card className="border-amber-200 bg-amber-50/40">
          <CardHeader>
            <CardTitle>Mandatory operational alerts</CardTitle>
            <CardDescription>
              Role assignments, acceptance decisions, and urgent clinical/IERS alerts remain enabled because they can affect patient-safety operations, institutional accountability, or access to an assigned duty. These notices use the in-app inbox even when optional delivery channels are disabled.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex items-center justify-between rounded-lg border bg-background p-3">
              <span><strong>Institutional role assignments</strong><span className="mt-1 block text-xs text-muted-foreground">Department Head, Departmental CPD Coordinator, ERCo, and related acceptance actions.</span></span>
              <span className="text-xs font-medium text-emerald-700">Always on</span>
            </div>
            <div className="flex items-center justify-between rounded-lg border bg-background p-3">
              <span><strong>Urgent clinical and IERS alerts</strong><span className="mt-1 block text-xs text-muted-foreground">The in-app alert remains available as a fallback for urgent activation workflows.</span></span>
              <span className="text-xs font-medium text-emerald-700">Always on</span>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
