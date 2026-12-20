import { useEffect, useState, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import {
  ClipboardCheck,
  FileText,
  Receipt,
  Printer,
  AlertTriangle,
  AlertCircle,
  CheckCircle2,
  XCircle,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import StatusBadge from "@/components/StatusBadge";
import { api } from "@/lib/api";
import { useMedicines } from "@/contexts/MedicineContext";
import { toast } from "@/hooks/use-toast";
import { formatCurrency, formatDate, formatDateTime } from "@/lib/utils";

const STATUS_FILTERS = ["All", "Placed", "Approved", "Rejected", "Billed"];

const StaffOrders = () => {
  const navigate = useNavigate();
  const { fetchMedicines } = useMedicines();
  const [statusFilter, setStatusFilter] = useState("All");
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);

  const [reviewOrder, setReviewOrder] = useState(null);
  const [rejectReason, setRejectReason] = useState("");
  const [actionBusy, setActionBusy] = useState(false);

  const [billPreview, setBillPreview] = useState(null);
  const [billingOrder, setBillingOrder] = useState(null);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.getAllOrders({ status: statusFilter });
      setOrders(data);
    } catch (err) {
      toast({ title: "Failed to load orders", description: err.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  const refreshSelectedOrder = async (orderId) => {
    const updated = await api.getOrderById(orderId);
    setReviewOrder(updated);
    await loadOrders();
  };

  // Step 1: Prescription review (separate from order approval)
  const handleReviewRx = async (status) => {
    if (!reviewOrder?.prescription) return;
    setActionBusy(true);
    try {
      await api.reviewPrescription(reviewOrder.prescription._id, {
        status,
        rejectionReason: status === "Rejected" ? rejectReason : "",
      });
      toast({
        title: `Prescription ${status}`,
        description:
          status === "Approved"
            ? "Prescription approved. Now approve the order as step 2."
            : "Prescription rejected.",
      });
      setRejectReason("");
      await refreshSelectedOrder(reviewOrder._id);
    } catch (err) {
      toast({ title: "Action failed", description: err.message, variant: "destructive" });
    } finally {
      setActionBusy(false);
    }
  };

  // Step 2: Order approval / rejection
  const handleApproveOrder = async (order) => {
    setActionBusy(true);
    try {
      await api.approveOrder(order._id);
      toast({ title: "Order approved", description: `${order.orderNumber} is now ready for billing.` });
      if (reviewOrder?._id === order._id) await refreshSelectedOrder(order._id);
      else await loadOrders();
    } catch (err) {
      toast({ title: "Cannot approve order", description: err.message, variant: "destructive" });
    } finally {
      setActionBusy(false);
    }
  };

  const handleRejectOrder = async (order) => {
    setActionBusy(true);
    try {
      await api.rejectOrder(order._id, { rejectionReason: rejectReason });
      toast({ title: "Order rejected", description: `${order.orderNumber} has been rejected.` });
      setRejectReason("");
      if (reviewOrder?._id === order._id) await refreshSelectedOrder(order._id);
      else await loadOrders();
    } catch (err) {
      toast({ title: "Cannot reject order", description: err.message, variant: "destructive" });
    } finally {
      setActionBusy(false);
    }
  };

  // Billing preview (FEFO + non-blocking low-stock warning)
  const openBillDialog = async (order) => {
    try {
      const preview = await api.getBillPreview(order._id);
      setBillingOrder(order);
      setBillPreview(preview);
    } catch (err) {
      toast({ title: "Could not load billing preview", description: err.message, variant: "destructive" });
    }
  };

  const confirmBilling = async () => {
    if (!billingOrder) return;
    setActionBusy(true);
    try {
      const billed = await api.billOrder(billingOrder._id);
      await fetchMedicines();
      toast({
        title: "Order billed",
        description: `${billed.orderNumber} billed and stock updated.`,
      });
      setBillPreview(null);
      setBillingOrder(null);
      navigate(`/orders/${billed._id}/bill`);
    } catch (err) {
      toast({ title: "Billing failed", description: err.message, variant: "destructive" });
    } finally {
      setActionBusy(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <Header />

      <main className="flex-1">
        <section className="hero-gradient py-12">
          <div className="container mx-auto px-4">
            <h1 className="font-display text-3xl md:text-4xl font-bold text-primary-foreground mb-2">
              Order Management
            </h1>
            <p className="text-primary-foreground/80">
              Review prescriptions, approve or reject orders, bill and print invoices
            </p>
          </div>
        </section>

        <section className="py-6 border-b bg-card">
          <div className="container mx-auto px-4 flex flex-wrap gap-2">
            {STATUS_FILTERS.map((st) => (
              <Button
                key={st}
                variant={statusFilter === st ? "default" : "outline"}
                size="sm"
                onClick={() => setStatusFilter(st)}
              >
                {st}
              </Button>
            ))}
          </div>
        </section>

        <section className="py-8">
          <div className="container mx-auto px-4 space-y-4">
            {loading ? (
              <p className="text-center py-12 text-muted-foreground">Loading orders...</p>
            ) : orders.length === 0 ? (
              <Card className="shadow-card">
                <CardContent className="py-12 text-center text-muted-foreground">
                  No orders found for &quot;{statusFilter}&quot;.
                </CardContent>
              </Card>
            ) : (
              orders.map((order) => (
                <Card key={order._id} className="shadow-card">
                  <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3">
                    <div>
                      <CardTitle className="font-display text-lg flex flex-wrap items-center gap-2">
                        {order.orderNumber}
                        <StatusBadge status={order.status} />
                        {order.requiresPrescription && (
                          <Badge variant="warning" className="text-xs">
                            Rx Required
                          </Badge>
                        )}
                      </CardTitle>
                      <p className="text-xs text-muted-foreground mt-1">
                        Customer: {order.customer?.name || "Unknown"} ({order.customer?.email || "—"}) • Placed{" "}
                        {formatDateTime(order.createdAt)}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-lg font-bold text-primary mr-2">
                        {formatCurrency(order.totalAmount)}
                      </span>
                      {order.status === "Placed" && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setRejectReason("");
                            setReviewOrder(order);
                          }}
                        >
                          <ClipboardCheck className="w-4 h-4" />
                          Review
                        </Button>
                      )}
                      {order.status === "Approved" && (
                        <Button variant="success" size="sm" onClick={() => openBillDialog(order)}>
                          <Receipt className="w-4 h-4" />
                          Bill Order
                        </Button>
                      )}
                      {order.status === "Billed" && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => navigate(`/orders/${order._id}/bill`)}
                        >
                          <Printer className="w-4 h-4" />
                          Print Bill
                        </Button>
                      )}
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-2 text-sm">
                    <div className="flex flex-wrap gap-x-6 gap-y-1 text-muted-foreground">
                      {order.items.map((it, idx) => (
                        <span key={idx}>
                          <strong className="text-foreground">{it.name}</strong> × {it.quantity}
                        </span>
                      ))}
                    </div>
                    {order.prescription && (
                      <div className="flex items-center gap-2 text-xs">
                        <FileText className="w-3.5 h-3.5 text-primary" />
                        <span>Prescription status:</span>
                        <StatusBadge status={order.prescription.status} />
                      </div>
                    )}
                    {order.lowStockWarnings?.length > 0 && (
                      <Alert variant="warning" className="py-2">
                        <AlertTriangle className="w-4 h-4" />
                        <AlertDescription className="text-xs">
                          Low stock after billing:{" "}
                          {order.lowStockWarnings
                            .map((w) => `${w.name} (${w.remainingQuantity} left, min ${w.minStockLevel})`)
                            .join(", ")}
                        </AlertDescription>
                      </Alert>
                    )}
                  </CardContent>
                </Card>
              ))
            )}
          </div>
        </section>
      </main>

      {/* Two-Step Review Dialog */}
      <Dialog open={Boolean(reviewOrder)} onOpenChange={(open) => !open && setReviewOrder(null)}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="font-display flex items-center gap-2">
              Review Order {reviewOrder?.orderNumber}
              {reviewOrder && <StatusBadge status={reviewOrder.status} />}
            </DialogTitle>
            <DialogDescription>
              All orders require staff approval before billing. Prescription orders require two separate steps.
            </DialogDescription>
          </DialogHeader>

          {reviewOrder && (
            <div className="space-y-4">
              <div className="rounded-md border divide-y text-sm">
                {reviewOrder.items.map((it, idx) => (
                  <div key={idx} className="flex items-center justify-between px-4 py-2">
                    <div>
                      <span className="font-medium">{it.name}</span>
                      {it.requiresPrescription && (
                        <Badge variant="warning" className="ml-2 text-[10px]">Rx</Badge>
                      )}
                      <span className="text-muted-foreground ml-2">× {it.quantity}</span>
                    </div>
                    <span>{formatCurrency(it.lineTotal)}</span>
                  </div>
                ))}
                <div className="flex justify-between px-4 py-2 font-bold bg-secondary/40">
                  <span>Total</span>
                  <span>{formatCurrency(reviewOrder.totalAmount)}</span>
                </div>
              </div>

              {/* Step 1: Prescription Review */}
              {reviewOrder.requiresPrescription && reviewOrder.prescription && (
                <div className="rounded-lg border p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="font-semibold text-sm flex items-center gap-2">
                      Step 1: Prescription Verification
                    </h4>
                    <StatusBadge status={reviewOrder.prescription.status} />
                  </div>
                  {reviewOrder.prescription.mimeType === "application/pdf" ? (
                    <iframe
                      src={reviewOrder.prescription.fileUrl || reviewOrder.prescription.dataUrl}
                      title="Prescription PDF"
                      className="w-full h-64 rounded border"
                    />
                  ) : (
                    <img
                      src={reviewOrder.prescription.fileUrl || reviewOrder.prescription.dataUrl}
                      alt={reviewOrder.prescription.originalFilename}
                      className="w-full max-h-64 object-contain rounded border bg-muted"
                    />
                  )}
                  {reviewOrder.prescription.status === "Pending" && (
                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="success"
                        size="sm"
                        disabled={actionBusy}
                        onClick={() => handleReviewRx("Approved")}
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        Approve Prescription
                      </Button>
                      <Button
                        variant="destructive"
                        size="sm"
                        disabled={actionBusy}
                        onClick={() => handleReviewRx("Rejected")}
                      >
                        <XCircle className="w-4 h-4" />
                        Reject Prescription
                      </Button>
                    </div>
                  )}
                </div>
              )}

              {/* Optional Rejection Reason */}
              {reviewOrder.status === "Placed" && (
                <div className="space-y-2">
                  <Label htmlFor="reject-reason">Rejection Reason (optional)</Label>
                  <Textarea
                    id="reject-reason"
                    value={rejectReason}
                    onChange={(e) => setRejectReason(e.target.value)}
                    placeholder="Add a note if rejecting the prescription or order..."
                    rows={2}
                  />
                </div>
              )}

              {/* Step 2: Order Decision */}
              {reviewOrder.status === "Placed" && (
                <div className="rounded-lg border p-4 space-y-3 bg-secondary/30">
                  <h4 className="font-semibold text-sm">
                    {reviewOrder.requiresPrescription ? "Step 2: Order Approval" : "Order Approval"}
                  </h4>
                  {reviewOrder.requiresPrescription && reviewOrder.prescription?.status !== "Approved" && (
                    <p className="text-xs text-muted-foreground">
                      Approve the prescription in Step 1 before approving this order.
                    </p>
                  )}
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="hero"
                      size="sm"
                      disabled={
                        actionBusy ||
                        (reviewOrder.requiresPrescription && reviewOrder.prescription?.status !== "Approved")
                      }
                      onClick={() => handleApproveOrder(reviewOrder)}
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      Approve Order
                    </Button>
                    <Button
                      variant="destructive"
                      size="sm"
                      disabled={actionBusy}
                      onClick={() => handleRejectOrder(reviewOrder)}
                    >
                      <XCircle className="w-4 h-4" />
                      Reject Order
                    </Button>
                  </div>
                </div>
              )}

              {reviewOrder.status === "Approved" && (
                <DialogFooter>
                  <Button
                    variant="success"
                    onClick={() => {
                      const target = reviewOrder;
                      setReviewOrder(null);
                      openBillDialog(target);
                    }}
                  >
                    <Receipt className="w-4 h-4" />
                    Proceed to Billing
                  </Button>
                </DialogFooter>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* FEFO Billing Preview Dialog */}
      <Dialog open={Boolean(billPreview)} onOpenChange={(open) => !open && setBillPreview(null)}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="font-display">
              Bill Order — {billPreview?.orderNumber}
            </DialogTitle>
            <DialogDescription>
              Non-expired stock will be allocated earliest expiry first (FEFO). Stock deducts only when you confirm billing.
            </DialogDescription>
          </DialogHeader>

          {billPreview && (
            <div className="space-y-4">
              {billPreview.blockers.length > 0 && (
                <Alert variant="destructive">
                  <AlertCircle className="w-4 h-4" />
                  <AlertTitle>Cannot Bill Order</AlertTitle>
                  <AlertDescription>
                    <ul className="list-disc pl-4 space-y-1 mt-1">
                      {billPreview.blockers.map((b, i) => (
                        <li key={i}>{b}</li>
                      ))}
                    </ul>
                  </AlertDescription>
                </Alert>
              )}

              {billPreview.lowStockWarnings.length > 0 && (
                <Alert variant="warning">
                  <AlertTriangle className="w-4 h-4" />
                  <AlertTitle>Low Stock Warning (does not block billing)</AlertTitle>
                  <AlertDescription>
                    <ul className="list-disc pl-4 space-y-1 mt-1">
                      {billPreview.lowStockWarnings.map((w) => (
                        <li key={w.medicineId}>
                          <strong>{w.name}</strong>: {w.remainingQuantity} remaining after this bill
                          (minimum level: {w.minStockLevel}; currently {w.availableBefore}).
                        </li>
                      ))}
                    </ul>
                  </AlertDescription>
                </Alert>
              )}

              <div className="rounded-md border divide-y text-sm">
                {billPreview.items.map((item) => (
                  <div key={item.medicineId} className="p-3 space-y-1.5">
                    <div className="flex justify-between font-medium">
                      <span>
                        {item.name} — Qty {item.requestedQuantity}
                      </span>
                      <span className={item.sufficient ? "text-success" : "text-destructive"}>
                        Usable: {item.availableBefore} → {item.remainingAfterBill} left
                      </span>
                    </div>
                    {item.allocations.length > 0 ? (
                      <div className="text-xs text-muted-foreground flex flex-wrap gap-2">
                        {item.allocations.map((a) => (
                          <Badge key={a.batchId} variant="secondary" className="font-normal">
                            Batch {a.batchNumber} (Exp {formatDate(a.expiryDate)}): {a.quantity}
                          </Badge>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-destructive">No usable non-expired batch stock available.</p>
                    )}
                  </div>
                ))}
              </div>

              <DialogFooter>
                <Button variant="outline" onClick={() => setBillPreview(null)}>
                  Cancel
                </Button>
                <Button
                  variant="success"
                  disabled={!billPreview.canBill || actionBusy}
                  onClick={confirmBilling}
                >
                  <Receipt className="w-4 h-4" />
                  {actionBusy ? "Billing..." : "Confirm & Generate Bill"}
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Footer />
    </div>
  );
};

export default StaffOrders;
