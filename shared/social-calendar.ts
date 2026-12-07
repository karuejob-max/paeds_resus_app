/** A rotating daily post for Paeds Resus channels. Captions carry no links; the admin card adds a tracked link per channel. */

export type Pillar = "teach" | "proof" | "offer" | "system";
export type DailyPost = { id: string; pillar: Pillar; audience: "nurses" | "interns" | "hospitals" | "all"; caption: string; imageIdea: string };

const OFFER_LINE = "Nurses: BLS and ACLS together from KES 2,500 by M-Pesa (NERP). Interns: IERP, KES 15,000 payable in instalments, from KES 2,500 by M-Pesa.";

export const DAILY_POSTS: DailyPost[] = [
  { id: "t1", pillar: "teach", audience: "all", caption: "First 10 seconds of a collapse: check for response and breathing, shout for help, send someone for the defibrillator. Do not walk away to look for it yourself.\n\nWhen did your team last practise this together?", imageIdea: "Nurse kneeling beside a mannequin, calling for help, ward background" },
  { id: "t2", pillar: "teach", audience: "nurses", caption: "Good compressions: hard, fast, and let the chest come back up. Around 100 to 120 a minute, with as few pauses as possible.\n\nTired arms are normal. That is why we swap compressors about every two minutes.", imageIdea: "Two nurses swapping at the chest of a training mannequin" },
  { id: "t3", pillar: "offer", audience: "nurses", caption: `Nurses of Kenya: be ready before the emergency finds you.\n\n${OFFER_LINE}\n\nBring 2 colleagues who enrol and pay their first instalment and you unlock PALS. Bring 5 and you unlock PALS and NRP.`, imageIdea: "Smiling nurse in teal scrubs holding a phone" },
  { id: "s1", pillar: "system", audience: "hospitals", caption: "Hospitals do not fail in emergencies because people do not care. They fail because the system was never built: trained teams, clear roles, equipment that works, and practice before the real day.\n\nThat is Hospital Preparedness.", imageIdea: "Resuscitation trolley and a team in a ward corridor" },
  { id: "t4", pillar: "teach", audience: "interns", caption: "Interns: the first time you lead a code should not be the first time you have thought about it.\n\nWho calls for help? Who takes the airway? Who records? Agree the roles before the emergency, not during it.", imageIdea: "Young doctor and nurse at a bedside, calm" },
  { id: "o1", pillar: "offer", audience: "interns", caption: `Interns: start your internship ready.\n\nIERP: KES 15,000 payable in instalments, from KES 2,500 by M-Pesa. BLS first, then ACLS.\n\nShare this with your intern group.`, imageIdea: "Group of interns in white coats" },
  { id: "s2", pillar: "system", audience: "hospitals", caption: "Ask your hospital five questions today:\n1. Who leads a cardiac arrest on night shift?\n2. Where is the defibrillator, and who checks it?\n3. When did the team last practise together?\n4. How is a call for help activated?\n5. What happens after, to learn from it?\n\nIf the answers are not clear, the system is not ready.", imageIdea: "Clipboard checklist beside a defibrillator" },
  { id: "t5", pillar: "teach", audience: "all", caption: "A cardiac arrest is a team sport. One person on compressions, one on the airway, one on the defibrillator, one recording, one leading.\n\nWho are the five on your ward tonight?", imageIdea: "Five-person resuscitation team around a mannequin" },
  { id: "o2", pillar: "offer", audience: "all", caption: `Share this with the colleague who should be trained.\n\n${OFFER_LINE}\n\nPay at your own pace. Your progress is saved.`, imageIdea: "Two nurses looking at a phone together" },
  { id: "p1", pillar: "proof", audience: "all", caption: "Every certificate on Paeds Resus started with one colleague telling another. Thank you to every nurse and intern who has shared the programme in their group.\n\nBring a colleague this week.", imageIdea: "Certificate on a desk with a stethoscope" },
  { id: "t6", pillar: "teach", audience: "nurses", caption: "Before a shift: know where the oxygen, suction, bag-valve-mask and defibrillator are. Thirty seconds of checking can save minutes when it matters.\n\nWhen did you last check yours?", imageIdea: "Nurse checking a resuscitation trolley" },
  { id: "s3", pillar: "system", audience: "hospitals", caption: "Directors of Nursing and hospital administrators: training one nurse helps one nurse. Training a whole ward, with roles, equipment checks and drills, changes how the hospital responds.\n\nThat is what Paeds Resus builds with Life Support, IERS and the ICPD Portal.", imageIdea: "Matron with a ward team, confident" },
  { id: "o3", pillar: "offer", audience: "nurses", caption: `Month end is close and many employers pay in the last week.\n\nNurses: BLS and ACLS together from KES 2,500 by M-Pesa. Pay any amount, at your own pace.\n\nShare with a colleague who has been meaning to start.`, imageIdea: "Nurse checking M-Pesa on her phone, ward background" },
  { id: "p2", pillar: "proof", audience: "nurses", caption: "Which of these have you done? BLS, ACLS, PALS, NRP.\n\nOur nurses and interns can work towards all four. PALS and NRP are Paeds Resus certificates, unlocked by bringing colleagues.\n\nHow many can you get by the end of the year?", imageIdea: "Four coloured badges: BLS, ACLS, PALS, NRP" },
];

/** Days since 1 Jan 2026 in Nairobi time, so every viewer sees the same post on the same day. */
export function dayNumber(now: Date): number {
  const eat = new Date(now.getTime() + 3 * 3_600_000);
  return Math.floor((Date.UTC(eat.getUTCFullYear(), eat.getUTCMonth(), eat.getUTCDate()) - Date.UTC(2026, 0, 1)) / 86_400_000);
}

export function postForDay(now: Date, offset = 0): DailyPost {
  const n = dayNumber(now) + offset;
  return DAILY_POSTS[((n % DAILY_POSTS.length) + DAILY_POSTS.length) % DAILY_POSTS.length];
}

export function trackedLink(base: string, post: DailyPost, channel: string): string {
  const path = post.audience === "interns" ? "/programs/ierp" : post.audience === "hospitals" ? "/hospital-preparedness" : "/programs/nerp-acls";
  return `${base.replace(/\/$/, "")}${path}?utm_source=${channel}&utm_medium=social&utm_campaign=daily-${post.id}`;
}
