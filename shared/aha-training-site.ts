/**
 * Paeds Resus Limited's American Heart Association Training Site recognition.
 * Source: AHA Training Site certificate supplied by the owner (ID TS70875,
 * recognised 29 Dec 2024 – 29 Dec 2026, signed by the Training Center Coordinator,
 * Mediplus Training Ltd). Update `validTo` when the recognition is renewed.
 * The public claim switches off automatically after `validTo`, so the site never
 * advertises a lapsed recognition.
 */
export const AHA_TRAINING_SITE = {
  name: "Paeds Resus Limited",
  id: "TS70875",
  validFrom: "2024-12-29",
  validTo: "2026-12-29",
  trainingCenterName: "Mediplus Training Ltd",
  trainingCenterId: "ZZ21596",
  trainingCenterLocation: "Nairobi, Kenya",
  verifyUrl: "https://ecards.heart.org/international",
} as const;

/** Inclusive of the whole final day, in East Africa Time. */
export function isAhaTrainingSiteRecognitionCurrent(now: Date = new Date()): boolean {
  const end = new Date(`${AHA_TRAINING_SITE.validTo}T23:59:59+03:00`);
  const start = new Date(`${AHA_TRAINING_SITE.validFrom}T00:00:00+03:00`);
  return now >= start && now <= end;
}

export function formatAhaTrainingSiteDate(iso: string): string {
  return new Date(`${iso}T12:00:00+03:00`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Africa/Nairobi",
  });
}
