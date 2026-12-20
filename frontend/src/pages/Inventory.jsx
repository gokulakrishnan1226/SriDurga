import { useEffect, useState, useCallback } from "react";
import { Boxes, AlertTriangle, History, Plus, Pencil } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { useAuth } from "@/contexts/AuthContext";
import { useMedicines } from "@/contexts/MedicineContext";
import { api } from "@/lib/api";
import { toast } from "@/hooks/use-toast";
import { formatDate, formatDateTime } from "@/lib/utils";

const REASON_LABELS = {
  INITIAL_STOCK: "Initial Stock",
  BATCH_ADDED: "Batch Added",
  MANUAL_CORRECTION: "Manual Correction",
  BILLED_ORDER: "Billed Order",
};

const Inventory = () => {
  const { user } = useAuth();
  const { fetchMedicines } = useMedicines();
  const isAdmin = user?.role === "admin";

  const [inventory, setInventory] = useState([]);
  const [movements, setMovements] = useState([]);
  const [loading, setLoading] = useState(true);
  const [reasonFilter, setReasonFilter] = useState("ALL");
  const [medicineFilter, setMedicineFilter] = useState("ALL");

  // Add batch dialog (admin only)
  const [batchTargetMed, setBatchTargetMed] = useState(null);
  const [batchForm, setBatchForm] = useState({ batchNumber: "", expiryDate: "", quantity: "", note: "" });
  const [busy, setBusy] = useState(false);

  // Correct stock dialog (admin only)
  const [editingBatch, setEditingBatch] = useState(null);
  const [correctForm, setCorrectForm] = useState({ batchNumber: "", expiryDate: "", quantity: "", note: "" });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [invData, movData] = await Promise.all([
        api.getInventory(),
        api.getStockMovements({
          medicineId: medicineFilter === "ALL" ? "" : medicineFilter,
          reason: reasonFilter === "ALL" ? "" : reasonFilter,
        }),
      ]);
      setInventory(invData);
      setMovements(movData);
    } catch (err) {
      toast({ title: "Failed to load inventory", description: err.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }, [medicineFilter, reasonFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const lowStockItems = inventory.filter((m) => m.isLowStock);

  const handleAddBatch = async (e) => {
    e.preventDefault();
    if (!batchTargetMed) return;
    setBusy(true);
    try {
      await api.addBatch(batchTargetMed._id, batchForm);
      await fetchMedicines();
      await loadData();
      toast({ title: "Batch added", description: `Batch added to ${batchTargetMed.name}.` });
      setBatchTargetMed(null);
      setBatchForm({ batchNumber: "", expiryDate: "", quantity: "", note: "" });
    } catch (err) {
      toast({ title: "Could not add batch", description: err.message, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  const openCorrectDialog = (med, batch) => {
    setEditingBatch({ med, batch });
    setCorrectForm({
      batchNumber: batch.batchNumber,
      expiryDate: batch.expiryDate,
      quantity: String(batch.quantity),
      note: "",
    });
  };

  const handleCorrectBatch = async (e) => {
    e.preventDefault();
    if (!editingBatch) return;
    setBusy(true);
    try {
      await api.correctBatch(editingBatch.batch._id, correctForm);
      await fetchMedicines();
      await loadData();
      toast({
        title: "Stock corrected",
        description: `Updated batch ${correctForm.batchNumber} for ${editingBatch.med.name}.`,
      });
      setEditingBatch(null);
    } catch (err) {
      toast({ title: "Correction failed", description: err.message, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <Header />

      <main className="flex-1">
        <section className="hero-gradient py-12">
          <div className="container mx-auto px-4">
            <h1 className="font-display text-3xl md:text-4xl font-bold text-primary-foreground mb-2">
              Inventory Management
            </h1>
            <p className="text-primary-foreground/80">
              {isAdmin
                ? "Track batches, expiry dates, low stock, and correct quantities"
                : "Read-only view of batches, expiry dates, low stock, and stock history"}
            </p>
          </div>
        </section>

        <section className="py-8">
          <div className="container mx-auto px-4">
            <Tabs defaultValue="batches" className="space-y-6">
              <TabsList className="flex-wrap h-auto">
                <TabsTrigger value="batches" className="gap-2">
                  <Boxes className="w-4 h-4" />
                  Stock & Batches
                </TabsTrigger>
                <TabsTrigger value="low-stock" className="gap-2">
                  <AlertTriangle className="w-4 h-4" />
                  Low Stock ({lowStockItems.length})
                </TabsTrigger>
                <TabsTrigger value="history" className="gap-2">
                  <History className="w-4 h-4" />
                  Stock History
                </TabsTrigger>
              </TabsList>

              {/* All Stock & Batches */}
              <TabsContent value="batches" className="space-y-4">
                {loading ? (
                  <p className="text-center py-12 text-muted-foreground">Loading inventory...</p>
                ) : (
                  inventory.map((med) => (
                    <Card key={med._id} className="shadow-card">
                      <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3">
                        <div>
                          <CardTitle className="font-display text-lg flex flex-wrap items-center gap-2">
                            {med.name}
                            {med.isLowStock ? (
                              <Badge variant="warning">Low Stock</Badge>
                            ) : (
                              <Badge variant="success">In Stock</Badge>
                            )}
                          </CardTitle>
                          <p className="text-xs text-muted-foreground mt-1">
                            {med.manufacturer} • Usable: <strong>{med.usableStock}</strong> • Expired:{" "}
                            <strong className={med.expiredStock > 0 ? "text-destructive" : ""}>
                              {med.expiredStock}
                            </strong>{" "}
                            • Minimum level: <strong>{med.minStockLevel}</strong>
                          </p>
                        </div>
                        {isAdmin && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setBatchTargetMed(med);
                              setBatchForm({ batchNumber: "", expiryDate: "", quantity: "", note: "" });
                            }}
                          >
                            <Plus className="w-4 h-4" />
                            Add Batch
                          </Button>
                        )}
                      </CardHeader>
                      <CardContent>
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead>Batch Number</TableHead>
                              <TableHead>Expiry Date</TableHead>
                              <TableHead>Quantity</TableHead>
                              <TableHead>Status</TableHead>
                              {isAdmin && <TableHead className="text-right">Action</TableHead>}
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {med.batches.length === 0 ? (
                              <TableRow>
                                <TableCell colSpan={isAdmin ? 5 : 4} className="text-muted-foreground text-center">
                                  No batches recorded.
                                </TableCell>
                              </TableRow>
                            ) : (
                              med.batches.map((batch) => (
                                <TableRow key={batch._id}>
                                  <TableCell className="font-medium">{batch.batchNumber}</TableCell>
                                  <TableCell>{formatDate(batch.expiryDate)}</TableCell>
                                  <TableCell>{batch.quantity}</TableCell>
                                  <TableCell>
                                    {batch.isExpired ? (
                                      <Badge variant="destructive">Expired</Badge>
                                    ) : batch.quantity === 0 ? (
                                      <Badge variant="secondary">Depleted</Badge>
                                    ) : (
                                      <Badge variant="success">Usable</Badge>
                                    )}
                                  </TableCell>
                                  {isAdmin && (
                                    <TableCell className="text-right">
                                      <Button
                                        variant="ghost"
                                        size="sm"
                                        onClick={() => openCorrectDialog(med, batch)}
                                      >
                                        <Pencil className="w-3.5 h-3.5 mr-1" />
                                        Correct Stock
                                      </Button>
                                    </TableCell>
                                  )}
                                </TableRow>
                              ))
                            )}
                          </TableBody>
                        </Table>
                      </CardContent>
                    </Card>
                  ))
                )}
              </TabsContent>

              {/* Low Stock List */}
              <TabsContent value="low-stock">
                <Card className="shadow-card">
                  <CardHeader>
                    <CardTitle className="font-display flex items-center gap-2">
                      <AlertTriangle className="w-5 h-5 text-warning" />
                      Low Stock Medicines
                    </CardTitle>
                    <p className="text-sm text-muted-foreground">
                      Medicines whose usable (non-expired) stock is at or below their minimum level
                    </p>
                  </CardHeader>
                  <CardContent>
                    {lowStockItems.length === 0 ? (
                      <p className="text-center py-8 text-muted-foreground">
                        All medicines are currently above their minimum stock levels.
                      </p>
                    ) : (
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Medicine</TableHead>
                            <TableHead>Manufacturer</TableHead>
                            <TableHead>Usable Stock</TableHead>
                            <TableHead>Expired Stock</TableHead>
                            <TableHead>Minimum Level</TableHead>
                            <TableHead>Status</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {lowStockItems.map((med) => (
                            <TableRow key={med._id}>
                              <TableCell className="font-medium">{med.name}</TableCell>
                              <TableCell>{med.manufacturer}</TableCell>
                              <TableCell className="font-bold text-destructive">{med.usableStock}</TableCell>
                              <TableCell>{med.expiredStock}</TableCell>
                              <TableCell>{med.minStockLevel}</TableCell>
                              <TableCell>
                                <Badge variant={med.usableStock === 0 ? "destructive" : "warning"}>
                                  {med.usableStock === 0 ? "Out of Stock" : "Low Stock"}
                                </Badge>
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    )}
                  </CardContent>
                </Card>
              </TabsContent>

              {/* Stock History */}
              <TabsContent value="history">
                <Card className="shadow-card">
                  <CardHeader className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                    <div>
                      <CardTitle className="font-display flex items-center gap-2">
                        <History className="w-5 h-5" />
                        Stock Change History
                      </CardTitle>
                      <p className="text-sm text-muted-foreground">
                        Every stock change recorded with who, when, how much, and why
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Select value={medicineFilter} onValueChange={setMedicineFilter}>
                        <SelectTrigger className="w-48">
                          <SelectValue placeholder="All medicines" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="ALL">All Medicines</SelectItem>
                          {inventory.map((m) => (
                            <SelectItem key={m._id} value={m._id}>
                              {m.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Select value={reasonFilter} onValueChange={setReasonFilter}>
                        <SelectTrigger className="w-44">
                          <SelectValue placeholder="All reasons" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="ALL">All Reasons</SelectItem>
                          <SelectItem value="INITIAL_STOCK">Initial Stock</SelectItem>
                          <SelectItem value="BATCH_ADDED">Batch Added</SelectItem>
                          <SelectItem value="MANUAL_CORRECTION">Manual Correction</SelectItem>
                          <SelectItem value="BILLED_ORDER">Billed Order</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </CardHeader>
                  <CardContent>
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>When</TableHead>
                          <TableHead>Who</TableHead>
                          <TableHead>Medicine</TableHead>
                          <TableHead>Batch</TableHead>
                          <TableHead>Change</TableHead>
                          <TableHead>Before → After</TableHead>
                          <TableHead>Why</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {movements.length === 0 ? (
                          <TableRow>
                            <TableCell colSpan={7} className="text-center text-muted-foreground py-8">
                              No stock changes match the current filters.
                            </TableCell>
                          </TableRow>
                        ) : (
                          movements.map((mv) => (
                            <TableRow key={mv._id}>
                              <TableCell className="text-xs whitespace-nowrap">
                                {formatDateTime(mv.performedAt)}
                              </TableCell>
                              <TableCell className="text-sm">
                                {mv.performedByName}
                                <span className="text-xs text-muted-foreground capitalize ml-1">
                                  ({mv.performedByRole})
                                </span>
                              </TableCell>
                              <TableCell className="font-medium">{mv.medicineName}</TableCell>
                              <TableCell className="text-xs">{mv.batchNumber}</TableCell>
                              <TableCell>
                                <span
                                  className={
                                    mv.change > 0
                                      ? "font-bold text-success"
                                      : mv.change < 0
                                        ? "font-bold text-destructive"
                                        : "font-medium"
                                  }
                                >
                                  {mv.change > 0 ? `+${mv.change}` : mv.change}
                                </span>
                              </TableCell>
                              <TableCell className="text-xs">
                                {mv.quantityBefore} → {mv.quantityAfter}
                              </TableCell>
                              <TableCell className="text-xs">
                                <span className="font-medium">{REASON_LABELS[mv.reason] || mv.reason}</span>
                                {mv.note && <span className="block text-muted-foreground">{mv.note}</span>}
                              </TableCell>
                            </TableRow>
                          ))
                        )}
                      </TableBody>
                    </Table>
                  </CardContent>
                </Card>
              </TabsContent>
            </Tabs>
          </div>
        </section>
      </main>

      {/* Add Batch Dialog (Admin) */}
      <Dialog open={Boolean(batchTargetMed)} onOpenChange={(open) => !open && setBatchTargetMed(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display">Add Batch — {batchTargetMed?.name}</DialogTitle>
            <DialogDescription>Record a new batch with expiry date and quantity.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleAddBatch} className="space-y-4 py-2">
            <div className="space-y-2">
              <Label htmlFor="batch-no">Batch Number *</Label>
              <Input
                id="batch-no"
                value={batchForm.batchNumber}
                onChange={(e) => setBatchForm((p) => ({ ...p, batchNumber: e.target.value }))}
                placeholder="e.g., PARA-27C"
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="batch-exp">Expiry Date *</Label>
                <Input
                  id="batch-exp"
                  type="date"
                  value={batchForm.expiryDate}
                  onChange={(e) => setBatchForm((p) => ({ ...p, expiryDate: e.target.value }))}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="batch-qty">Quantity *</Label>
                <Input
                  id="batch-qty"
                  type="number"
                  min="0"
                  step="1"
                  value={batchForm.quantity}
                  onChange={(e) => setBatchForm((p) => ({ ...p, quantity: e.target.value }))}
                  placeholder="e.g., 100"
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="batch-note">Note (optional)</Label>
              <Input
                id="batch-note"
                value={batchForm.note}
                onChange={(e) => setBatchForm((p) => ({ ...p, note: e.target.value }))}
                placeholder="e.g., Supplier invoice #402"
              />
            </div>
            <DialogFooter>
              <Button type="submit" variant="hero" disabled={busy}>
                {busy ? "Saving..." : "Add Batch"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Correct Stock Dialog (Admin) */}
      <Dialog open={Boolean(editingBatch)} onOpenChange={(open) => !open && setEditingBatch(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display">
              Correct Stock — {editingBatch?.med.name}
            </DialogTitle>
            <DialogDescription>
              A reason is required and will be logged in the stock history.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCorrectBatch} className="space-y-4 py-2">
            <div className="space-y-2">
              <Label htmlFor="corr-batch">Batch Number *</Label>
              <Input
                id="corr-batch"
                value={correctForm.batchNumber}
                onChange={(e) => setCorrectForm((p) => ({ ...p, batchNumber: e.target.value }))}
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="corr-exp">Expiry Date *</Label>
                <Input
                  id="corr-exp"
                  type="date"
                  value={correctForm.expiryDate}
                  onChange={(e) => setCorrectForm((p) => ({ ...p, expiryDate: e.target.value }))}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="corr-qty">Corrected Quantity *</Label>
                <Input
                  id="corr-qty"
                  type="number"
                  min="0"
                  step="1"
                  value={correctForm.quantity}
                  onChange={(e) => setCorrectForm((p) => ({ ...p, quantity: e.target.value }))}
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="corr-note">Reason for Correction *</Label>
              <Textarea
                id="corr-note"
                value={correctForm.note}
                onChange={(e) => setCorrectForm((p) => ({ ...p, note: e.target.value }))}
                placeholder="e.g., Damaged strips removed during audit"
                rows={2}
              />
            </div>
            <DialogFooter>
              <Button type="submit" variant="hero" disabled={busy}>
                {busy ? "Saving..." : "Save Correction"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Footer />
    </div>
  );
};

export default Inventory;
