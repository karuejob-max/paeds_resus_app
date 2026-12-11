import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
  ADULT_ACLS_BAG_RATES, ADULT_ACLS_COMPRESSION_RATIOS, ADULT_ACLS_PACER_RATES, ADULT_ACLS_FLUID_BOLUSES_ML, ADULT_ACLS_NORADRENALINE_DOSES, ADULT_ACLS_OXYGEN_DEVICES,
  describeAdultAclsOxygen, type AdultAclsCommand, type AdultAclsCompressionRatio, type AdultAclsEtco2Category, type AdultAclsOxygenDevice, type AdultAclsState,
} from "@shared/adult-acls-simulation-world";

/**
 * Oxygen, breaths and circulation are given the way an instructor says them: which device, how much, how fast.
 * Changing the dose is a different decision from the one before, so it is never the same button pressed twice.
 */
const Pill = ({ children, onClick, disabled, current }: { children: ReactNode; onClick: () => void; disabled?: boolean; current?: boolean }) => (
  <Button type="button" variant={current ? "secondary" : "outline"} size="sm" disabled={disabled} onClick={onClick} className="h-auto min-w-0 max-w-full justify-start whitespace-normal break-words py-2 text-left">
    {current ? "Now: " : ""}{children}
  </Button>
);
const Step = ({ question, children }: { question: string; children: ReactNode }) => (
  <div className="min-w-0 max-w-full space-y-2 rounded-md border border-slate-300 bg-white p-3" data-testid="care-picker">
    <p className="text-sm font-medium">{question}</p>
    <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:flex-wrap [&>button]:w-full sm:[&>button]:w-auto">{children}</div>
  </div>
);

type Props = { state: AdultAclsState; busy: boolean; onGive: (command: AdultAclsCommand) => void };

export { Pill, Step };
export function OxygenPicker({ state, busy, onGive }: Props) {
  const [open, setOpen] = useState(false);
  const [device, setDevice] = useState<AdultAclsOxygenDevice | null>(null);
  const on = state.environment.oxygen;
  const close = () => { setOpen(false); setDevice(null); };
  if (!open) {
    return <Pill disabled={busy} onClick={() => setOpen(true)}>{on && on.device !== "bag_mask" ? `Change the oxygen (on ${describeAdultAclsOxygen(on)})` : on?.device === "bag_mask" ? "Oxygen is going in through the bag-mask" : "Give oxygen"}</Pill>;
  }
  if (!device) {
    return <Step question="Which device?">
      {(Object.keys(ADULT_ACLS_OXYGEN_DEVICES) as AdultAclsOxygenDevice[]).map((d) => <Pill key={d} disabled={busy} current={on?.device === d} onClick={() => setDevice(d)}>{ADULT_ACLS_OXYGEN_DEVICES[d].label}</Pill>)}
      <Pill disabled={busy} onClick={close}>Cancel</Pill>
    </Step>;
  }
  return <Step question={`${ADULT_ACLS_OXYGEN_DEVICES[device].label}: how many litres a minute?`}>
    {ADULT_ACLS_OXYGEN_DEVICES[device].flows.map((flow) => <Pill key={flow} disabled={busy} current={on?.device === device && on.flowLpm === flow} onClick={() => { onGive({ type: "give_oxygen", device, flowLpm: flow }); close(); }}>{flow} litres a minute</Pill>)}
    <Pill disabled={busy} onClick={() => setDevice(null)}>Back</Pill>
  </Step>;
}

const RATE_LABEL: Record<number, string> = { 6: "One breath every 10 seconds (6 a minute)", 10: "One breath every 6 seconds (10 a minute)", 20: "One breath every 3 seconds (20 a minute)" };
const RATIO_LABEL: Record<AdultAclsCompressionRatio, string> = {
  "30:2": "30 compressions, then 2 breaths (30:2)",
  "15:2": "15 compressions, then 2 breaths (15:2)",
  continuous: "Keep compressing and squeeze a breath over them every 6 seconds",
};
export function BagPicker({ state, busy, onGive, label = "Give breaths with a bag-mask" }: Props & { label?: string }) {
  const [open, setOpen] = useState(false);
  const arrestNoAirway = state.patient.phase === "cardiac_arrest" && state.environment.cprActive && !state.environment.airway;
  const was = state.environment.ventilationSupport;
  if (arrestNoAirway) {
    if (!open) return <Pill disabled={busy} onClick={() => setOpen(true)}>{was?.ratio ? `Change how the breaths are given (now ${was.ratio === "continuous" ? "continuous" : was.ratio})` : label}</Pill>;
    return <Step question="There is no advanced airway yet. How do you want the breaths given between compressions?">
      {ADULT_ACLS_COMPRESSION_RATIOS.map((ratio) => <Pill key={ratio} disabled={busy} current={was?.ratio === ratio} onClick={() => { onGive({ type: "assist_ventilation", ratio }); setOpen(false); }}>{RATIO_LABEL[ratio]}</Pill>)}
      <Pill disabled={busy} onClick={() => setOpen(false)}>Cancel</Pill>
    </Step>;
  }
  const withAirway = state.patient.phase === "cardiac_arrest" && !!state.environment.airway;
  const wasRate = was && !was.ratio ? was.ratePerMin : undefined;
  if (!open) return <Pill disabled={busy} onClick={() => setOpen(true)}>{wasRate ? `Change the breathing rate (now ${wasRate} a minute)` : withAirway ? "Give breaths through the airway at a set rate" : label}</Pill>;
  return <Step question={withAirway ? "The airway is in. How often do you want the breaths while compressions carry on?" : "How often do you want the breaths?"}>
    {ADULT_ACLS_BAG_RATES.map((rate) => <Pill key={rate} disabled={busy} current={wasRate === rate} onClick={() => { onGive({ type: "assist_ventilation", ratePerMin: rate }); setOpen(false); }}>{RATE_LABEL[rate]}</Pill>)}
    <Pill disabled={busy} onClick={() => setOpen(false)}>Cancel</Pill>
  </Step>;
}

const ETCO2_CHOICES: { reading: AdultAclsEtco2Category; label: string }[] = [
  { reading: "no_waveform", label: "No trace at all: the tube is not in the trachea" },
  { reading: "low", label: "A low number: the compressions are not good enough" },
  { reading: "adequate", label: "A good number: the compressions are working, keep them going" },
  { reading: "sudden_rise", label: "A sudden jump to a normal number: the heart may have restarted" },
];
/** Advanced airway, then capnography: confirm the tube, read the trace, decide what it means and what to do about it. */
export function AirwayCapnoPanel({ state, busy, onGive }: Props) {
  const air = state.environment.airway;
  const cap = state.environment.capnography;
  const read = (state.observations as Record<string, unknown>).etco2 !== undefined;
  const arrest = state.patient.phase === "cardiac_arrest";
  // A question collapses once it has been answered; reading the trace again opens it afresh.
  const idx = (pred: (e: AdultAclsState["events"][number]) => boolean) => { for (let i = state.events.length - 1; i >= 0; i--) if (pred(state.events[i])) return i; return -1; };
  const lastRead = idx((e) => e.code === "assessment.etco2");
  const lastInterpreted = idx((e) => e.type === "capnography_read");
  const lastActed = idx((e) => ["airway_fixed", "airway_checked", "cpr_quality"].includes(e.type));
  const askMeaning = lastRead > lastInterpreted;
  const askAction = lastInterpreted > lastRead && lastInterpreted > lastActed;
  if (!air) {
    if (!arrest || !state.environment.cprActive) return null;
    return <Step question="Which advanced airway do you want?">
      <Pill disabled={busy} onClick={() => onGive({ type: "place_advanced_airway", airway: "ett" })}>Place an endotracheal tube</Pill>
      <Pill disabled={busy} onClick={() => onGive({ type: "place_advanced_airway", airway: "supraglottic" })}>Place a supraglottic airway</Pill>
    </Step>;
  }
  return <div className="space-y-2">
    {!cap && <Pill disabled={busy} onClick={() => onGive({ type: "attach_capnography" })}>Attach waveform capnography</Pill>}
    {cap && <Pill disabled={busy} onClick={() => onGive({ type: "assess", target: "etco2" })}>{read ? "Read the capnography trace again" : "Read the capnography trace"}</Pill>}
    {cap && read && askMeaning && <Step question="What does the trace tell you?">
      {ETCO2_CHOICES.map((c) => <Pill key={c.reading} disabled={busy} onClick={() => onGive({ type: "interpret_capnography", reading: c.reading })}>{c.label}</Pill>)}
    </Step>}
    {cap && read && arrest && askAction && <Step question="What do you want to do about it?">
      <Pill disabled={busy} onClick={() => onGive({ type: "fix_airway", action: "reposition" })}>Pull the tube back and reposition it</Pill>
      <Pill disabled={busy} onClick={() => onGive({ type: "fix_airway", action: "replace" })}>Take the tube out and place a new one</Pill>
      <Pill disabled={busy} onClick={() => onGive({ type: "coach_cpr" })}>Coach better compressions and swap the compressor</Pill>
    </Step>}
  </div>;
}

export function CirculationPicker({ state, busy, onGive }: Props) {
  const [open, setOpen] = useState<null | "choose" | "fluid" | "pressor">(null);
  const pf = state.environment.perfusion;
  const summary = pf && (pf.fluidMl || pf.noradrenalineMcgKgMin) ? [pf.fluidMl ? `${pf.fluidMl} mL of fluid so far` : "", pf.noradrenalineMcgKgMin ? `noradrenaline at ${pf.noradrenalineMcgKgMin} mcg/kg/min` : ""].filter(Boolean).join(", ") : "";
  // Repeating the last bolus is one tap, not three: the card remembers what was given.
  const lastBolus = [...state.events].reverse().map((e) => /method=fluid_bolus.*volumeMl=(\d+)/.exec(e.pressed ?? "")?.[1]).find(Boolean);
  if (!open) return <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:flex-wrap">
    {lastBolus && <Pill disabled={busy} onClick={() => onGive({ type: "support_perfusion", method: "fluid_bolus", volumeMl: Number(lastBolus) })}>{`Another ${lastBolus} mL of fluid`}</Pill>}
    <Pill disabled={busy} onClick={() => setOpen("choose")}>{summary ? `Do more for the circulation (${summary})` : "Support the circulation"}</Pill>
  </div>;
  if (open === "choose") return <Step question="How do you want to support the circulation?">
    <Pill disabled={busy} onClick={() => setOpen("fluid")}>Give a fluid bolus</Pill>
    <Pill disabled={busy} onClick={() => setOpen("pressor")}>{pf?.noradrenalineMcgKgMin ? "Change the noradrenaline infusion" : "Start a noradrenaline infusion"}</Pill>
    <Pill disabled={busy} onClick={() => setOpen(null)}>Cancel</Pill>
  </Step>;
  if (open === "fluid") return <Step question="How much fluid, as a quick bolus?">
    {ADULT_ACLS_FLUID_BOLUSES_ML.map((ml) => <Pill key={ml} disabled={busy} onClick={() => { onGive({ type: "support_perfusion", method: "fluid_bolus", volumeMl: ml }); setOpen(null); }}>{ml} mL</Pill>)}
    <Pill disabled={busy} onClick={() => setOpen("choose")}>Back</Pill>
  </Step>;
  return <Step question="Noradrenaline: at what dose?">
    {ADULT_ACLS_NORADRENALINE_DOSES.map((dose) => <Pill key={dose} disabled={busy} current={pf?.noradrenalineMcgKgMin === dose} onClick={() => { onGive({ type: "support_perfusion", method: "vasopressor", doseMcgKgMin: dose }); setOpen(null); }}>{dose} micrograms per kg per minute</Pill>)}
    <Pill disabled={busy} onClick={() => setOpen("choose")}>Back</Pill>
  </Step>;
}

/**
 * The pacer is a machine with a rate and an output, not a button. Pressing "pace" only puts the pads on: the learner turns the
 * current up until the monitor shows a wide QRS after every spike (electrical capture) AND a pulse comes with every paced beat
 * (mechanical capture), then leaves the output 10 mA above the level where capture came.
 */
export function PacerPanel({ state, busy, onGive }: Props) {
  const pc = state.environment.pacer;
  const secured = state.events.some((e) => e.type === "pacing_secured");
  const failed = state.events.some((e) => e.type === "pacing_failed") && !state.events.some((e) => e.type === "calcium");
  const sedated = state.events.some((e) => e.type === "sedation");
  if (!pc) {
    return <Step question="Start transcutaneous pacing: at what rate? Pacing hurts: if the patient is awake, a small dose of analgesia or sedation comes first.">
      {ADULT_ACLS_PACER_RATES.map((rate) => <Pill key={rate} disabled={busy} onClick={() => onGive({ type: "pace", rate })}>Start pacing at {rate} a minute</Pill>)}
    </Step>;
  }
  return <div className="min-w-0 max-w-full space-y-2 rounded-md border border-slate-300 bg-white p-3" data-testid="pacer-panel">
    <p className="text-sm font-medium">Pacer: {pc.rate} a minute, <span data-testid="pacer-ma">{pc.currentMa} mA</span>{secured ? " · capture confirmed" : ""}</p>
    <p className="text-xs text-slate-600">Turn the current up until you see a wide QRS after every spike on the monitor AND feel a pulse with every paced beat (at the groin, or on the pleth: the neck twitches with the pacer). Then leave the output 10 mA above where capture came.</p>
    {failed && <p className="rounded border border-amber-300 bg-amber-50 p-2 text-xs text-amber-950" data-testid="pacer-failed">A QRS with no pulse at full output is not capture. More current will not fix it: check the pads, treat the cause, bridge with an infusion and call for expert help.</p>}
    {!sedated && <p className="text-xs text-slate-600" data-testid="pacer-pain">Pacing hurts. If {state.patient.mentalStatus === "unresponsive" ? "they" : "the patient is awake, "}a small dose of analgesia or sedation comes first (under "Medicines" below).</p>}
    <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:flex-wrap [&>button]:w-full sm:[&>button]:w-auto">
      <Pill disabled={busy} onClick={() => onGive({ type: "adjust_pacer", deltaMa: 10 })}>Turn the current up by 10 mA</Pill>
      <Pill disabled={busy} onClick={() => onGive({ type: "adjust_pacer", deltaMa: -10 })}>Turn the current down by 10 mA</Pill>
      <Pill disabled={busy} onClick={() => onGive({ type: "check_pacer", kind: "electrical" })}>Look at the monitor: is there a QRS after each spike?</Pill>
      <Pill disabled={busy} onClick={() => onGive({ type: "check_pacer", kind: "mechanical" })}>Feel for a pulse with each paced beat</Pill>
    </div>
  </div>;
}
