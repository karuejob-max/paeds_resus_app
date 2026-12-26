import { google, calendar_v3 } from "googleapis";
import { mappingMatchesEvent, nextDeliveryAfterProviderResult, type CommunityProviderOutcome } from "./community-option-b";

export type CalendarAttendeeMutation = {
  calendarId: string;
  eventId: string;
  attendeeEmail: string;
  sendUpdates: "all";
  idempotencyKey: string;
};

export type CalendarEventReadback = {
  calendarId: string;
  eventId: string;
  meetCode: string | null;
  startsAt: Date;
  attendeeEmails: string[];
  etag?: string;
};

export interface CommunityCalendarProvider {
  readEvent(input: { calendarId: string; eventId: string }): Promise<CalendarEventReadback>;
  addAttendee(input: CalendarAttendeeMutation): Promise<{ requestId?: string; outcome: Exclude<CommunityProviderOutcome, "submitted"> | "unknown"; errorMessageRedacted?: string }>;
}

function meetCodeFromEvent(event: calendar_v3.Schema$Event): string | null {
  const uri = event.conferenceData?.entryPoints?.find(entry => entry.entryPointType === "video")?.uri;
  const match = uri?.match(/meet\.google\.com\/([a-z0-9-]+)/i);
  return match?.[1] ?? null;
}

function safeProviderToken(value: unknown) {
  return String(value ?? "unknown")
    .replace(/[^a-zA-Z0-9_.-]/g, "")
    .slice(0, 64) || "unknown";
}

export function redactCalendarProviderError(error: unknown, operation = "read") {
  if (error instanceof Error && error.message === "Calendar mapping mismatch; attendee mutation blocked for manual review.") {
    return error.message;
  }
  const candidate = error as {
    code?: number | string;
    status?: number | string;
    errors?: Array<{ reason?: string }>;
    response?: {
      status?: number | string;
      data?: {
        error?: {
          status?: string;
          errors?: Array<{ reason?: string }>;
        } | string;
      };
    };
  };
  const providerError = candidate.response?.data?.error;
  const status = candidate.response?.status ?? candidate.status ?? candidate.code;
  const reason = (typeof providerError === "object" ? providerError.errors?.[0]?.reason ?? providerError.status : providerError)
    ?? candidate.errors?.[0]?.reason;
  const details = [
    status == null ? null : `HTTP ${status}`,
    `reason=${safeProviderToken(reason)}`,
  ].filter(Boolean).join("; ");
  return `Google Calendar provider ${operation} failed (${details}).`;
}

function configuredGoogleCalendarClients() {
  if (process.env.COMMUNITY_CALENDAR_ENABLED !== "1") return null;
  const serviceAccount = process.env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim();
  const refreshToken = process.env.GOOGLE_CALENDAR_REFRESH_TOKEN?.trim();
  const clientId = process.env.GOOGLE_OAUTH_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_OAUTH_CLIENT_SECRET?.trim();
  const serviceAccountClient = serviceAccount ? (() => {
    const credentials = JSON.parse(serviceAccount) as { client_email: string; private_key: string };
    return google.calendar({
      version: "v3",
      auth: new google.auth.JWT({
        email: credentials.client_email,
        key: credentials.private_key.replace(/\\n/g, "\n"),
        scopes: ["https://www.googleapis.com/auth/calendar"],
      }),
    });
  })() : null;
  const oauthClient = refreshToken && clientId && clientSecret ? (() => {
    const auth = new google.auth.OAuth2(clientId, clientSecret);
    auth.setCredentials({ refresh_token: refreshToken });
    return google.calendar({ version: "v3", auth });
  })() : null;
  if (!serviceAccountClient && !oauthClient) return null;
  return {
    readClient: serviceAccountClient ?? oauthClient,
    attendeeClient: oauthClient ?? serviceAccountClient,
  };
}

export class GoogleCommunityCalendarProvider implements CommunityCalendarProvider {
  private readonly clients = configuredGoogleCalendarClients();

  private requireReadClient() {
    if (!this.clients?.readClient) throw new Error("Google Calendar provider is not configured or is disabled.");
    return this.clients.readClient;
  }

  private requireAttendeeClient() {
    if (!this.clients?.attendeeClient) throw new Error("Google Calendar provider is not configured or is disabled.");
    return this.clients.attendeeClient;
  }

  async readEvent(input: { calendarId: string; eventId: string }): Promise<CalendarEventReadback> {
    const event = await this.requireReadClient().events.get({
      calendarId: input.calendarId,
      eventId: input.eventId,
    }) as { data: calendar_v3.Schema$Event };
    const data = event.data;
    const startsAt = data.start?.dateTime ? new Date(data.start.dateTime) : null;
    if (!startsAt || Number.isNaN(startsAt.getTime())) throw new Error("Calendar event has no usable date-time.");
    return {
      calendarId: input.calendarId,
      eventId: input.eventId,
      meetCode: meetCodeFromEvent(data),
      startsAt,
      attendeeEmails: (data.attendees ?? []).map((attendee: calendar_v3.Schema$EventAttendee) => attendee.email?.toLowerCase()).filter((email: string | undefined): email is string => Boolean(email)),
      etag: data.etag ?? undefined,
    };
  }

  async addAttendee(input: CalendarAttendeeMutation) {
    const client = this.requireAttendeeClient();
    try {
      const event = await client.events.get({ calendarId: input.calendarId, eventId: input.eventId }) as { data: calendar_v3.Schema$Event };
      const attendees = event.data.attendees ?? [];
      if (attendees.some((attendee: calendar_v3.Schema$EventAttendee) => attendee.email?.toLowerCase() === input.attendeeEmail.toLowerCase())) {
        return { requestId: event.data.etag ?? undefined, outcome: "succeeded" as const };
      }
      attendees.push({ email: input.attendeeEmail });
      const updated = await client.events.patch({
        calendarId: input.calendarId,
        eventId: input.eventId,
        requestBody: { attendees },
        sendUpdates: "all",
        conferenceDataVersion: 1,
      });
      return { requestId: updated.data.etag ?? undefined, outcome: "succeeded" as const };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const diagnostic = redactCalendarProviderError(error, "attendee update");
      if (/timeout|temporarily|rate|429|5\d\d/i.test(message)) return { outcome: "unknown" as const, errorMessageRedacted: diagnostic };
      return { outcome: "failed" as const, errorMessageRedacted: diagnostic };
    }
  }
}

export class UnconfiguredCommunityCalendarProvider implements CommunityCalendarProvider {
  async readEvent(): Promise<CalendarEventReadback> {
    throw new Error("COMMUNITY_CALENDAR_PROVIDER is not configured; Increment 0 feasibility is incomplete.");
  }
  async addAttendee(): Promise<{ outcome: "unknown" }> {
    throw new Error("Real Google Calendar delivery is disabled until account/API feasibility is verified.");
  }
}

export function getCommunityCalendarProvider(): CommunityCalendarProvider {
  return configuredGoogleCalendarClients() ? new GoogleCommunityCalendarProvider() : new UnconfiguredCommunityCalendarProvider();
}

export function assertAuthoritativeMapping(mapping: { calendarId: string; calendarEventId: string; expectedMeetCode: string; expectedStartsAt: Date }, event: CalendarEventReadback) {
  if (!mappingMatchesEvent(mapping, event)) throw new Error("Calendar mapping mismatch; attendee mutation blocked for manual review.");
}

export function completeProviderAttempt(args: { eligible: boolean; leaseOwnerMatches: boolean; generationMatches: boolean; outcome: CommunityProviderOutcome }) {
  return nextDeliveryAfterProviderResult(args);
}
