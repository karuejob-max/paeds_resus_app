import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { LegalExternalLink } from "@/components/LegalExternalLink";

const LINK = "text-primary underline";

/** The one consent tick box. The documents are a tap away for anyone who wants to read them. */
export function AcceptTermsCheckbox({ id, checked, onChange }: { id: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <div className="flex items-start gap-3">
      <Checkbox id={id} checked={checked} onCheckedChange={(v) => onChange(v === true)} />
      <Label htmlFor={id} className="cursor-pointer text-sm font-normal leading-snug">
        <span>
          I accept the <LegalExternalLink href="/terms" className={LINK}>Terms</LegalExternalLink>,{" "}
          <LegalExternalLink href="/privacy" className={LINK}>Privacy Policy</LegalExternalLink> and{" "}
          <LegalExternalLink href="/legal/clinical-use" className={LINK}>ResusGPS intended use</LegalExternalLink>.
        </span>
      </Label>
    </div>
  );
}
