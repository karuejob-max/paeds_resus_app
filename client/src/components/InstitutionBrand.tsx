import { useRef, useState, type CSSProperties } from "react";
import { BadgeCheck, ImagePlus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { MyRolesStrip, type MyRoleLine } from "@/components/MyRolesStrip";
import { ACCENT_PRESETS, DEFAULT_ACCENT, LOGO_MAX_BYTES, accentOrDefault, checkAccent } from "@shared/institution-branding";

/** The institution's name, logo and colour. Anyone in the institution can read it; only administrators change it. */
export function useInstitutionBrand(institutionId: number | null | undefined) {
  return trpc.institutionBranding.get.useQuery({ institutionId: institutionId ?? 0 }, { enabled: Boolean(institutionId), staleTime: 5 * 60_000, retry: 1 });
}

/** Big, plain name at the top of the workspace, with the logo and colour once the institution has set them up. */
export function InstitutionBanner({ institutionId, institutionName, roleText, scopeText, statusText, myRoles }: { institutionId: number | null; institutionName: string; roleText?: string; scopeText?: string; statusText?: string; myRoles?: MyRoleLine[] }) {
  const brand = useInstitutionBrand(institutionId);
  const accent = accentOrDefault(brand.data?.accent);
  return (
    <header className="overflow-hidden rounded-xl border bg-white shadow-sm dark:bg-slate-900" data-institution-banner style={{ borderTop: `4px solid ${accent}` }}>
      <div className="flex flex-wrap items-center gap-4 px-4 py-4 sm:px-5">
        {brand.data?.logoDataUrl ? <img src={brand.data.logoDataUrl} alt={`${institutionName} logo`} className="h-14 max-w-[180px] object-contain" /> : null}
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em]" style={{ color: accent }}>Facility workspace</p>
          <h1 className="break-words text-2xl font-bold leading-tight text-foreground sm:text-3xl">{institutionName}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
            {brand.data?.verified ? <span className="inline-flex items-center gap-1 text-green-700"><BadgeCheck className="h-4 w-4" aria-hidden />Verified institution</span> : null}
            {roleText ? <span>{brand.data?.verified ? "· " : ""}{roleText}</span> : null}
            {scopeText ? <span>· {scopeText}</span> : null}
          </p>
          <MyRolesStrip roles={myRoles} className="mt-2" />
        </div>
        {statusText ? <span className="rounded-full border px-3 py-1 text-xs font-medium">{statusText}</span> : null}
      </div>
    </header>
  );
}

/** Top of a report on screen and in print: reads as the institution's own report, prepared through Paeds Resus. */
export function BrandedReportHeader({ institutionId, institutionName, title, subtitle }: { institutionId: number; institutionName: string; title: string; subtitle?: string }) {
  const brand = useInstitutionBrand(institutionId);
  const accent = accentOrDefault(brand.data?.accent);
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-lg px-4 py-3 text-white" style={{ backgroundColor: accent, WebkitPrintColorAdjust: "exact", printColorAdjust: "exact" } as CSSProperties} data-branded-report-header>
      <div className="min-w-0 flex-1">
        <p className="break-words text-lg font-bold leading-tight">{institutionName}</p>
        <p className="text-sm opacity-95">{title}</p>
        <p className="text-[11px] opacity-80">Prepared through Paeds Resus{subtitle ? ` · ${subtitle}` : ""}</p>
      </div>
      {brand.data?.logoDataUrl ? <span className="rounded-md bg-white p-1.5"><img src={brand.data.logoDataUrl} alt="" className="h-10 max-w-[140px] object-contain" /></span> : null}
    </div>
  );
}

/** Any picture becomes a small plain PNG: this also removes hidden data such as location or camera details. */
async function toLogoPng(file: File): Promise<string> {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error("Choose a PNG, JPG or WebP picture.");
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => { const i = new Image(); i.onload = () => resolve(i); i.onerror = () => reject(new Error("That picture could not be opened.")); i.src = url; });
    for (const maxWidth of [480, 360, 240]) {
      const scale = Math.min(1, maxWidth / img.naturalWidth, (maxWidth / 3) / img.naturalHeight);
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
      canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL("image/png");
      if (dataUrl.length * 0.75 < LOGO_MAX_BYTES * 0.9) return dataUrl;
    }
    throw new Error("That logo is too detailed. Use a simpler or smaller picture.");
  } finally { URL.revokeObjectURL(url); }
}

/** One-time setup for administrators. */
export function InstitutionBrandingCard({ institutionId, institutionName }: { institutionId: number; institutionName: string }) {
  const utils = trpc.useUtils();
  const brand = useInstitutionBrand(institutionId);
  const save = trpc.institutionBranding.set.useMutation({
    onSuccess: () => { void utils.institutionBranding.get.invalidate({ institutionId }); toast.success("Saved. New reports will use this."); },
    onError: e => toast.error(e.data?.code === "BAD_REQUEST" ? e.message : "We could not save that just now. Please try again."),
  });
  const [pendingLogo, setPendingLogo] = useState<string | null>(null);
  const [accentText, setAccentText] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const savedAccent = accentOrDefault(brand.data?.accent);
  const accentInput = accentText ?? savedAccent;
  const accentCheck = checkAccent(accentInput);
  const previewAccent = accentCheck.ok ? accentCheck.hex : savedAccent;
  const previewLogo = pendingLogo ?? brand.data?.logoDataUrl ?? null;
  const dirty = pendingLogo !== null || (accentText !== null && accentCheck.ok && accentCheck.hex !== savedAccent);

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">Reports and workspace look</CardTitle>
        <CardDescription>Set this once. Your name, logo and colour appear at the top of your workspace and on every report, so a report you take to your board looks like your institution's.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="overflow-hidden rounded-lg border" aria-label="Preview of a report header">
          <div className="flex flex-wrap items-center gap-3 px-4 py-3 text-white" style={{ backgroundColor: previewAccent }}>
            <div className="min-w-0 flex-1"><p className="break-words text-lg font-bold leading-tight">{institutionName}</p><p className="text-sm opacity-95">Readiness brief</p><p className="text-[11px] opacity-80">Prepared through Paeds Resus</p></div>
            {previewLogo ? <span className="rounded-md bg-white p-1.5"><img src={previewLogo} alt="" className="h-10 max-w-[140px] object-contain" /></span> : null}
          </div>
          <p className="bg-muted/30 px-4 py-2 text-xs text-muted-foreground">Preview. Status colours (green, amber, red) always stay the same so reports are read the same way everywhere.</p>
        </div>

        <div className="space-y-2">
          <p className="text-sm font-medium">Logo</p>
          <div className="flex flex-wrap items-center gap-2">
            <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" id="institution-logo-file" onChange={async e => {
              const file = e.target.files?.[0]; e.target.value = "";
              if (!file) return;
              try { setPendingLogo(await toLogoPng(file)); } catch (err) { toast.error(err instanceof Error ? err.message : "That picture could not be used."); }
            }} />
            <Button type="button" variant="outline" size="sm" onClick={() => fileRef.current?.click()}><ImagePlus className="mr-1 h-4 w-4" />{previewLogo ? "Choose a different logo" : "Add your logo"}</Button>
            {brand.data?.logoDataUrl || brand.data?.logoWaitingForVerification ? <Button type="button" variant="ghost" size="sm" disabled={save.isPending} onClick={() => { setPendingLogo(null); save.mutate({ institutionId, logoDataUrl: null }); }}><Trash2 className="mr-1 h-4 w-4" />Remove logo</Button> : null}
          </div>
          <p className="text-xs text-muted-foreground">Any PNG, JPG or WebP. We resize it and keep it small. A wide logo works best.</p>
          {brand.data && !brand.data.verified ? <p className="rounded-md border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900">Your logo is shown on reports once your institution is verified. This stops anyone dressing up a report as another hospital. You can add it now and it will appear automatically after verification.</p> : null}
        </div>

        <div className="space-y-2">
          <p className="text-sm font-medium">Accent colour</p>
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Accent colour">
            {ACCENT_PRESETS.map(p => (
              <button key={p.hex} type="button" title={p.name} aria-label={p.name} aria-pressed={accentInput.toLowerCase() === p.hex} onClick={() => setAccentText(p.hex)}
                className={`h-8 w-8 rounded-full border-2 ${accentInput.toLowerCase() === p.hex ? "border-foreground" : "border-transparent"}`} style={{ backgroundColor: p.hex }} />
            ))}
            <input className="h-9 w-28 rounded-md border bg-background px-2 text-sm" value={accentInput} maxLength={7} onChange={e => setAccentText(e.target.value)} aria-label="Colour code" />
          </div>
          {!accentCheck.ok ? <p className="text-xs text-red-700">{accentCheck.message}</p> : <p className="text-xs text-muted-foreground">Only dark colours are offered so white text on your reports stays easy to read.</p>}
        </div>

        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" disabled={!dirty || save.isPending} onClick={() => save.mutate({ institutionId, ...(pendingLogo ? { logoDataUrl: pendingLogo } : {}), ...(accentText !== null && accentCheck.ok ? { accentColor: accentCheck.hex } : {}) }, { onSuccess: () => { setPendingLogo(null); setAccentText(null); } })}>{save.isPending ? "Saving…" : "Save"}</Button>
          {savedAccent !== DEFAULT_ACCENT ? <Button type="button" size="sm" variant="ghost" onClick={() => { setAccentText(null); save.mutate({ institutionId, accentColor: null }); }}>Use the default colour</Button> : null}
        </div>
      </CardContent>
    </Card>
  );
}
