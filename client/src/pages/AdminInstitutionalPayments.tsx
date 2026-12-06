import { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Building2, CheckCircle2, Loader2, RefreshCw, Shield } from "lucide-react";
import { toast } from "sonner";

export default function AdminInstitutionalPayments() {
  const { user, isAuthenticated, loading } = useAuth();
  const [, setLocation] = useLocation();
  const [selectedOrder, setSelectedOrder] = useState<number | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<"bank_transfer" | "card">("bank_transfer");
  const [reference, setReference] = useState("");
  const [reason, setReason] = useState("");
  const utils = trpc.useUtils();
  const isAdmin = isAuthenticated && (user as { role?: string })?.role === "admin";

  useEffect(() => {
    if (!loading && !isAuthenticated) setLocation("/login");
    if (!loading && isAuthenticated && !isAdmin) setLocation("/");
  }, [loading, isAuthenticated, isAdmin, setLocation]);

  const orders = trpc.institutionalLifeSupport.listPendingInstitutionalOrders.useQuery(undefined, { enabled: isAdmin });
  const contracts = trpc.ilsContracts.adminListPending.useQuery(undefined, { enabled: isAdmin });
  const review = trpc.ilsContracts.adminReview.useMutation({
    onSuccess: async () => { toast.success("Agreement reviewed"); setRejectNote(""); await utils.ilsContracts.adminListPending.invalidate(); },
    onError: (error) => toast.error(error.message),
  });
  const [rejectNote, setRejectNote] = useState("");
  const institutions = trpc.ilsContracts.adminListInstitutions.useQuery(undefined, { enabled: isAdmin });
  const requestContract = trpc.ilsContracts.request.useMutation({
    onSuccess: async () => { await utils.ilsContracts.adminListInstitutions.invalidate(); },
    onError: (error) => toast.error(error.message),
  });
  const uploadSigned = trpc.ilsContracts.uploadSigned.useMutation({
    onSuccess: async () => {
      toast.success("Signed copy uploaded. Approve it in the list above.");
      setUploadFor(null); setUploadFile(null); setSignerName(""); setSignerTitle("");
      await Promise.all([utils.ilsContracts.adminListInstitutions.invalidate(), utils.ilsContracts.adminListPending.invalidate()]);
    },
    onError: (error) => toast.error(error.message),
  });
  const [uploadFor, setUploadFor] = useState<number | null>(null);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [signerName, setSignerName] = useState("");
  const [signerTitle, setSignerTitle] = useState("");
  const [agreementSearch, setAgreementSearch] = useState("");
  const submitSigned = (contractId: number) => {
    if (!uploadFile) return;
    if (!["application/pdf", "image/jpeg", "image/png"].includes(uploadFile.type)) return toast.error("Use a PDF, JPG or PNG file.");
    if (uploadFile.size > 5 * 1024 * 1024) return toast.error("The file must be 5 MB or smaller.");
    const reader = new FileReader();
    reader.onload = () => uploadSigned.mutate({ contractId, signerName: signerName.trim(), signerTitle: signerTitle.trim(), fileName: uploadFile.name, contentType: uploadFile.type as "application/pdf" | "image/jpeg" | "image/png", fileBase64: String(reader.result) });
    reader.onerror = () => toast.error("Could not read the file");
    reader.readAsDataURL(uploadFile);
  };
  const openSigned = async (contractId: number) => {
    try { const r = await utils.ilsContracts.adminSignedFileUrl.fetch({ contractId }); window.open(r.url, "_blank", "noopener"); } catch (e) { toast.error(e instanceof Error ? e.message : "Could not open file"); }
  };
  const openProofs = async (orderId: number) => {
    try {
      const rows = await utils.institutionalLifeSupport.getPaymentProofs.fetch({ orderId });
      if (!rows.length) return toast.info("No proof reported for this order yet.");
      toast.info(rows.map(r => `Ref ${r.bankReference}${r.note ? ` (${r.note})` : ""}`).join(" · "));
      rows.forEach(r => { if (r.url) window.open(r.url, "_blank", "noopener"); });
    } catch (e) { toast.error(e instanceof Error ? e.message : "Could not load proof"); }
  };
  const confirm = trpc.institutionalLifeSupport.confirmManualIlsPayment.useMutation({
    onSuccess: async () => {
      toast.success("Payment recorded and ILSP access activated");
      setSelectedOrder(null);
      setReference("");
      setReason("");
      await utils.institutionalLifeSupport.listPendingInstitutionalOrders.invalidate();
    },
    onError: (error) => toast.error(error.message),
  });

  if (loading || !isAdmin) return <div className="min-h-screen flex items-center justify-center"><p className="text-muted-foreground">Loading…</p></div>;

  return (
    <div className="min-h-screen bg-background p-4 md:p-8">
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2"><Shield className="h-5 w-5" /><p className="text-sm text-muted-foreground">Platform finance controls</p></div>
            <h1 className="text-2xl md:text-3xl font-semibold">Institutional payments</h1>
            <p className="text-muted-foreground">Record verified bank-transfer or card settlement for institutional ILSP orders.</p>
          </div>
          <Button variant="outline" onClick={() => orders.refetch()} disabled={orders.isFetching}><RefreshCw className={orders.isFetching ? "h-4 w-4 animate-spin" : "h-4 w-4"} /><span className="ml-2">Refresh</span></Button>
        </div>
        <Alert><Building2 className="h-4 w-4" /><AlertTitle>Controlled confirmation</AlertTitle><AlertDescription>Confirm only after finance has verified the settlement. Every confirmation records the reference, reason, and acting administrator.</AlertDescription></Alert>
        {orders.isError && <Alert variant="destructive"><AlertTitle>Could not load pending orders</AlertTitle><AlertDescription>{orders.error.message}</AlertDescription></Alert>}
        <Card>
          <CardHeader><CardTitle>Signed agreements to review</CardTitle><CardDescription>Approve to let the institution place and pay its first order.</CardDescription></CardHeader>
          <CardContent>
            {!contracts.data?.length ? <div className="flex items-center gap-2 text-muted-foreground"><CheckCircle2 className="h-4 w-4" />No signed agreements waiting.</div> : <div className="space-y-3">{contracts.data.map((c) => <div key={c.id} className="rounded-lg border p-4 space-y-2"><p className="font-medium">{c.companyName} · {c.number}</p><p className="text-sm text-muted-foreground">Signed by {c.signerName} ({c.signerTitle})</p><div className="flex flex-wrap items-center gap-2"><Button variant="outline" size="sm" onClick={() => void openSigned(c.id)}>View signed copy</Button><Button size="sm" disabled={review.isPending} onClick={() => review.mutate({ contractId: c.id, decision: "approve" })}>Approve</Button><Input className="max-w-xs" value={rejectNote} onChange={(e) => setRejectNote(e.target.value)} placeholder="If rejecting: what to fix" /><Button variant="destructive" size="sm" disabled={review.isPending || rejectNote.trim().length < 3} onClick={() => review.mutate({ contractId: c.id, decision: "reject", note: rejectNote.trim() })}>Reject</Button></div></div>)}</div>}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Agreements by institution</CardTitle><CardDescription>Upload a signed copy on an institution's behalf (for example one sent by WhatsApp or email). It then appears above for approval.</CardDescription></CardHeader>
          <CardContent className="space-y-3">
            <Input value={agreementSearch} onChange={(e) => setAgreementSearch(e.target.value)} placeholder="Search institution" className="max-w-sm" />
            {institutions.isLoading ? <p className="text-muted-foreground">Loading…</p> : (institutions.data ?? []).filter((i) => i.companyName.toLowerCase().includes(agreementSearch.trim().toLowerCase())).slice(0, 25).map((i) => (
              <div key={i.institutionId} className="rounded-lg border p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-medium">{i.companyName}</p>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline">{i.status === "none" ? "No agreement" : i.status.replace("_", " ")}</Badge>
                    {i.contractId && <a className="text-sm underline" href={`/api/ils-contract/${i.contractId}.pdf`} target="_blank" rel="noreferrer">Agreement PDF</a>}
                    {i.status === "none" && <Button size="sm" variant="outline" disabled={requestContract.isPending} onClick={() => requestContract.mutate({ institutionId: i.institutionId })}>Generate agreement</Button>}
                    {i.contractId && (i.status === "sent" || i.status === "rejected") && <Button size="sm" onClick={() => setUploadFor(i.contractId)}>Upload signed copy</Button>}
                  </div>
                </div>
                {i.contractId && uploadFor === i.contractId && (
                  <div className="grid gap-2 md:grid-cols-3">
                    <Input value={signerName} onChange={(e) => setSignerName(e.target.value)} placeholder="Signatory full name" />
                    <Input value={signerTitle} onChange={(e) => setSignerTitle(e.target.value)} placeholder="Signatory title" />
                    <input type="file" accept="application/pdf,image/jpeg,image/png" onChange={(e) => setUploadFile(e.target.files?.[0] ?? null)} />
                    <div className="flex gap-2 md:col-span-3"><Button size="sm" disabled={uploadSigned.isPending || !uploadFile || signerName.trim().length < 2 || signerTitle.trim().length < 2} onClick={() => submitSigned(i.contractId!)}>{uploadSigned.isPending ? "Uploading…" : "Upload"}</Button><Button size="sm" variant="ghost" onClick={() => setUploadFor(null)}>Cancel</Button></div>
                  </div>
                )}
              </div>
            ))}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Pending ILSP orders</CardTitle><CardDescription>Automated M-Pesa orders are not shown here unless they remain pending and ready for payment.</CardDescription></CardHeader>
          <CardContent>
            {orders.isLoading ? <p className="text-muted-foreground">Loading…</p> : !orders.data?.length ? <div className="flex items-center gap-2 text-muted-foreground"><CheckCircle2 className="h-4 w-4" />No pending institutional ILSP orders.</div> : <div className="space-y-3">{orders.data.map((order) => <div key={order.id} className="rounded-lg border p-4 space-y-3"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="font-medium">{order.companyName} · Order #{order.id}</p><p className="text-sm text-muted-foreground">{order.providerCount} providers · Training {new Date(order.trainingDate).toLocaleDateString()}</p></div><Badge variant="outline">KES {Number(order.totalAmountKes).toLocaleString()}</Badge></div>{selectedOrder === order.id ? <form className="grid gap-3 md:grid-cols-4" onSubmit={(event) => { event.preventDefault(); confirm.mutate({ orderId: order.id, paymentMethod, transactionReference: reference, reason }); }}><div><Label htmlFor={`method-${order.id}`}>Method</Label><select id={`method-${order.id}`} value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value as "bank_transfer" | "card")} className="mt-1 h-10 w-full rounded-md border bg-background px-3 text-sm"><option value="bank_transfer">Bank transfer</option><option value="card">Card</option></select></div><div><Label htmlFor={`ref-${order.id}`}>Transaction reference</Label><Input id={`ref-${order.id}`} value={reference} onChange={(event) => setReference(event.target.value)} placeholder="Bank/card reference" required minLength={3} /></div><div><Label htmlFor={`reason-${order.id}`}>Reason</Label><Input id={`reason-${order.id}`} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Finance verification note" required minLength={3} /></div><div className="flex items-end gap-2"><Button type="submit" disabled={confirm.isPending}>{confirm.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Confirm payment"}</Button><Button type="button" variant="ghost" onClick={() => setSelectedOrder(null)}>Cancel</Button></div></form> : <div className="flex flex-wrap gap-2"><Button variant="outline" size="sm" onClick={() => void openProofs(order.id)}>View proof of payment</Button><Button variant="outline" size="sm" onClick={() => setSelectedOrder(order.id)}>Record manual payment</Button></div>}</div>)}</div>}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

