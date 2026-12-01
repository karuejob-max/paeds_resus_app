import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { capitalizeNameWords, type NameParts } from "@shared/person-name";

/**
 * Three boxes for a person's name, so nobody has to guess what "full name" means.
 * `idPrefix` keeps the labels unique when more than one form is on a page.
 */
export default function NameFields({ value, onChange, onlyTwoNames, onOnlyTwoNamesChange, idPrefix = "name" }: {
  value: NameParts;
  onChange: (next: NameParts) => void;
  onlyTwoNames: boolean;
  onOnlyTwoNamesChange: (next: boolean) => void;
  idPrefix?: string;
}) {
  const set = (patch: Partial<NameParts>) => onChange({ ...value, ...patch });
  return (
    <div className="space-y-2">
      <div className="grid gap-2 sm:grid-cols-3">
        <div className="space-y-1">
          <Label htmlFor={`${idPrefix}-first`} className="text-xs">First name</Label>
          <Input id={`${idPrefix}-first`} autoComplete="given-name" value={value.first} onChange={e => set({ first: capitalizeNameWords(e.target.value) })} placeholder="e.g. Jane" />
        </div>
        <div className="space-y-1">
          <Label htmlFor={`${idPrefix}-second`} className="text-xs">Second name</Label>
          <Input id={`${idPrefix}-second`} autoComplete="additional-name" value={value.second} onChange={e => set({ second: capitalizeNameWords(e.target.value) })} placeholder={onlyTwoNames ? "Not needed" : "e.g. Wanjiru"} disabled={onlyTwoNames} />
        </div>
        <div className="space-y-1">
          <Label htmlFor={`${idPrefix}-surname`} className="text-xs">Surname</Label>
          <Input id={`${idPrefix}-surname`} autoComplete="family-name" value={value.surname} onChange={e => set({ surname: capitalizeNameWords(e.target.value) })} placeholder="e.g. Muthoni" />
        </div>
      </div>
      <label className="flex items-center gap-2 text-xs text-muted-foreground">
        <input type="checkbox" checked={onlyTwoNames} onChange={e => { onOnlyTwoNamesChange(e.target.checked); if (e.target.checked) set({ second: "" }); }} />
        I only have two names
      </label>
    </div>
  );
}
