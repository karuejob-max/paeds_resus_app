import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
  ADULT_ACLS_BAG_RATES, ADULT_ACLS_FLUID_BOLUSES_ML, ADULT_ACLS_NORADRENALINE_DOSES, ADULT_ACLS_OXYGEN_DEVICES,
  describeAdultAclsOxygen, type AdultAclsCommand, type AdultAclsOxygenDevice, type AdultAclsState,
} from "@shared/adult-acls-simulation-world";

/**
 * Oxygen, breaths and circulation are given the way an instructor says them: which device, how much, how fast.
 * Changing the dose is a different decision from the one before, so it is never the same button pressed twice.
 */
const Pill = ({ children, onClick, disabled, current }: { children: ReactNode; onClick: () => void; disabled?: boolean; current?: boolean }) => (
  <Button type="button" variant={current ? "secondary" : "outline"} size="sm" disabled={disabled} onClick={onClick} className="h-auto whitespace-normal py-2 text-left">
    {current ? "Now: " : ""}{children}
  </Button>
);
const Step = ({ question, children }: { question: string; children: ReactNode }) => (
  <div className="space-y-2 rounded-md border border-slate-300 bg-white p-3" data-testid="care-picker">
    <p className="text-sm font-medium">{question}</p>
    <div className="flex flex-wrap gap-2">{children}</div>
  </div>
);

type Props = { state: AdultAclsState; busy: boolean; onGive: (command: AdultAclsCommand) => void };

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
export function BagPicker({ state, busy, onGive, label = "Give breaths with a bag-mask" }: Props & { label?: string }) {
  const [open, setOpen] = useState(false);
  const was = state.environment.ventilationSupport?.ratePerMin;
  if (!open) return <Pill disabled={busy} onClick={() => setOpen(true)}>{was ? `Change the breathing rate (now ${was} a minute)` : label}</Pill>;
  return <Step question="How often do you want the breaths?">
    {ADULT_ACLS_BAG_RATES.map((rate) => <Pill key={rate} disabled={busy} current={was === rate} onClick={() => { onGive({ type: "assist_ventilation", ratePerMin: rate }); setOpen(false); }}>{RATE_LABEL[rate]}</Pill>)}
    <Pill disabled={busy} onClick={() => setOpen(false)}>Cancel</Pill>
  </Step>;
}

export function CirculationPicker({ state, busy, onGive }: Props) {
  const [open, setOpen] = useState<null | "choose" | "fluid" | "pressor">(null);
  const pf = state.environment.perfusion;
  const summary = pf && (pf.fluidMl || pf.noradrenalineMcgKgMin) ? [pf.fluidMl ? `${pf.fluidMl} mL of fluid so far` : "", pf.noradrenalineMcgKgMin ? `noradrenaline at ${pf.noradrenalineMcgKgMin} mcg/kg/min` : ""].filter(Boolean).join(", ") : "";
  if (!open) return <Pill disabled={busy} onClick={() => setOpen("choose")}>{summary ? `Do more for the circulation (${summary})` : "Support the circulation"}</Pill>;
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
