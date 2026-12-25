# Code Ready Community launch handoff

## Current production state

- Production service: `paeds-resus-sg`
- Public URL: https://www.paedsresus.com
- Public Code Ready route: https://www.paedsresus.com/code-ready-community
- Liveness check: `GET https://www.paedsresus.com/api/health` returned `{"ok":true,"status":"live"}` on 2026-12-25.
- Migration 0239 is applied. Migration 0238 remains excluded.
- Google service account credential is stored only in Render encrypted environment storage; never commit or paste it into chat.
- Render variables configured on Singapore service: `GOOGLE_SERVICE_ACCOUNT_JSON` and `COMMUNITY_CALENDAR_ENABLED=1`.

## Programme and sessions

- Approved programme: `Code Ready Community — BLS & ACLS Readiness Sessions`.
- Period: 28 December 2026 – 27 January 2027.
- Timezone: Africa/Nairobi.
- Fifteen sessions were materialized through the authenticated admin workflow.
- All sessions are currently private/draft and show `Meet pending`.
- Publication is correctly blocked until all 15 Meet URLs and readiness checks exist.
- No registrations, attendance, payments, invitations, or unrelated records were created.

## Dedicated Google Calendar

- Calendar name: `Code Ready Community — 2026/2027`.
- Owner: `karuejob@gmail.com`.
- Timezone: `(GMT+03:00) East Africa Time`.
- Calendar ID: `0f2e5c83a5ca97a24ef90950ced1a6a3fdb7fc3b512dc8c67a8857e415c739bb@group.calendar.google.com`.
- Settings URL observed: https://calendar.google.com/calendar/u/0/r/settings/calendar/MGYyZTVjODNhNWNhOTdhMjRlZjkwOTUwY2VkMWE2YTNmZGI3ZmMzYjUxMmRjOGM2N2E4ODU3ZTQxNWM3MzliYkBncm91cC5jYWxlbmRhci5nb29nbGUuY29t
- Description: Authoritative Code Ready Community BLS and ACLS sessions for Paeds Resus. Shared with the production Calendar worker for verified event readback and attendee delivery only.
- The organiser's primary calendar was not used. Existing unrelated events were not modified.

## Remaining execution order

1. In this calendar's `Shared with` section, add `code-ready-calendar-prod@gen-lang-client-0792787054.iam.gserviceaccount.com` with `Make changes to events`.
2. Confirm the service-account share and calendar ID without exposing credentials.
3. Create exactly 15 separate Google Calendar events in this dedicated calendar, each with one Google Meet link, matching the fixed session manifest.
4. Verify event identity, Meet code, date/time, and admission settings for all 15 events.
5. Add each Meet URL to the corresponding private Paeds Resus session.
6. Create authoritative session-to-event mappings and verify them through the application.
7. Run the labelled no-payment pilot: email verification, outbox state, attendee update, provider journal, Join the Session, invited direct entry, uninvited blocking, and no unintended payment/unrelated records.
8. Publish only after every launch gate passes.

## Important safety rules

- Do not publish while any session is missing a Meet URL or has an unverified admission configuration.
- Do not use the primary personal calendar for programme events.
- Do not set `guestsCanSeeOtherGuests=false` through the invitation worker; guest-list privacy must be verified separately in Calendar.
- `sendUpdates=all` means Google accepted the attendee update and requested notifications; it does not prove email delivery.
- Never blindly retry an ambiguous provider outcome; use `blocked_manual_review` and reconcile the provider journal first.

## Calendar share and event creation progress

The production Calendar service account was added to the dedicated calendar on 2026-12-25 with **Make changes and see all event details**. This is sufficient for event readback and attendee updates and does not grant calendar-sharing administration.

All fifteen approved events have now been created manually in the dedicated calendar. Each was created as a separate one-hour event at 8:00–9:00pm Africa/Nairobi with a newly generated Google Meet link and no attendees:

| Date | Topic | Meet code observed |
|---|---|---|
| 2026-12-28 | BLS readiness | `ztk-genv-aue` |
| 2026-12-29 | ACLS readiness | `sgv-xbjg-hep` |
| 2026-12-30 | BLS & ACLS readiness | `zjh-ahtd-wyr` |
| 2027-01-04 | BLS readiness | `wnb-qthh-hyc` |
| 2027-01-05 | ACLS readiness | `nja-ofgy-hqa` |
| 2027-01-06 | BLS & ACLS readiness | `pkx-wwoh-ogd` |
| 2027-01-11 | BLS readiness | `sui-pfpt-nwt` |
| 2027-01-12 | ACLS readiness | `eds-ekhr-itc` |
| 2027-01-13 | BLS & ACLS readiness | `cfi-eghz-vnr` |
| 2027-01-18 | BLS readiness | `eus-ebiv-pxt` |
| 2027-01-19 | ACLS readiness | `omp-etne-yjj` |
| 2027-01-20 | BLS & ACLS readiness | `vfa-eduo-evi` |
| 2027-01-25 | BLS readiness | `ukm-xqea-aiq` |
| 2027-01-26 | ACLS readiness | `eyo-gpwd-zwy` |
| 2027-01-27 | BLS & ACLS readiness | `myf-hvzi-xcc` |

The Calendar event creation step is complete. The programme remains private/draft, and no Meet URL has yet been entered into the Paeds Resus session records. Event identity, admission settings, authoritative mappings and application-side Meet URL updates remain separate verification steps.
