import { useEffect, useState } from "react";
import { Plus, Pencil, Trash2, Package, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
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
import { Badge } from "@/components/ui/badge";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { useMedicines } from "@/contexts/MedicineContext";
import { api } from "@/lib/api";
import { toast } from "@/hooks/use-toast";
import { formatCurrency, formatDate } from "@/lib/utils";

const defaultCategories = [
  "Pain Relief",
  "Antibiotics",
  "Gastric",
  "Allergy",
  "Diabetes",
  "Vitamins",
  "Cardiac",
  "Respiratory",
  "Other",
];

// Extracted outside Admin to prevent remount/focus loss on keystrokes (bug fixed from original Admin.tsx)
const MedicineFormFields = ({
  formData,
  setFormData,
  allCategories,
  includeInitialBatch,
  onSubmit,
  submitLabel,
  submitting,
}) => (
  <form
    onSubmit={(e) => {
      e.preventDefault();
      onSubmit();
    }}
    className="grid gap-4 py-2"
  >
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
      <div className="space-y-2">
        <Label htmlFor="med-name">Medicine Name *</Label>
        <Input
          id="med-name"
          value={formData.name}
          onChange={(e) => setFormData((prev) => ({ ...prev, name: e.target.value }))}
          placeholder="e.g., Paracetamol 500mg"
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="med-manufacturer">Manufacturer *</Label>
        <Input
          id="med-manufacturer"
          value={formData.manufacturer}
          onChange={(e) => setFormData((prev) => ({ ...prev, manufacturer: e.target.value }))}
          placeholder="e.g., Sun Pharma"
        />
      </div>
    </div>

    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
      <div className="space-y-2">
        <Label htmlFor="med-category">Category *</Label>
        <Select
          value={formData.category}
          onValueChange={(value) => setFormData((prev) => ({ ...prev, category: value }))}
        >
          <SelectTrigger id="med-category">
            <SelectValue placeholder="Select category" />
          </SelectTrigger>
          <SelectContent>
            {allCategories.map((cat) => (
              <SelectItem key={cat} value={cat}>
                {cat}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-2">
        <Label htmlFor="med-unit">Unit *</Label>
        <Input
          id="med-unit"
          value={formData.unit}
          onChange={(e) => setFormData((prev) => ({ ...prev, unit: e.target.value }))}
          placeholder="e.g., Strip of 10"
        />
      </div>
    </div>

    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
      <div className="space-y-2">
        <Label htmlFor="med-price">Price (₹) *</Label>
        <Input
          id="med-price"
          type="number"
          min="0"
          step="0.01"
          value={formData.price}
          onChange={(e) => setFormData((prev) => ({ ...prev, price: e.target.value }))}
          placeholder="e.g., 45"
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="med-min-stock">Minimum Stock Level *</Label>
        <Input
          id="med-min-stock"
          type="number"
          min="0"
          step="1"
          value={formData.minStockLevel}
          onChange={(e) => setFormData((prev) => ({ ...prev, minStockLevel: e.target.value }))}
          placeholder="Default: 10"
        />
      </div>
    </div>

    <div className="space-y-2">
      <Label htmlFor="med-description">Description</Label>
      <Input
        id="med-description"
        value={formData.description}
        onChange={(e) => setFormData((prev) => ({ ...prev, description: e.target.value }))}
        placeholder="Brief description of the medicine"
      />
    </div>

    <div className="flex items-center justify-between rounded-lg border px-4 py-3">
      <div>
        <Label htmlFor="med-rx-switch" className="font-medium">
          Prescription Required (Rx)
        </Label>
        <p className="text-xs text-muted-foreground">
          Customers must upload a prescription before ordering
        </p>
      </div>
      <Switch
        id="med-rx-switch"
        checked={Boolean(formData.requiresPrescription)}
        onCheckedChange={(checked) =>
          setFormData((prev) => ({ ...prev, requiresPrescription: checked }))
        }
      />
    </div>

    {includeInitialBatch && (
      <div className="rounded-lg border bg-secondary/40 p-4 space-y-3">
        <p className="text-sm font-medium">Initial Stock Batch (Optional)</p>
        <div className="grid grid-cols-1 sm:grid-cols-[1fr_1.35fr_0.75fr] gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="init-batch-no">Batch Number</Label>
            <Input
              id="init-batch-no"
              value={formData.batchNumber}
              onChange={(e) => setFormData((prev) => ({ ...prev, batchNumber: e.target.value }))}
              placeholder="e.g., B-2601"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="init-batch-exp">Expiry Date</Label>
            <Input
              id="init-batch-exp"
              type="date"
              value={formData.expiryDate}
              onChange={(e) => setFormData((prev) => ({ ...prev, expiryDate: e.target.value }))}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="init-batch-qty">Quantity</Label>
            <Input
              id="init-batch-qty"
              type="number"
              min="0"
              step="1"
              value={formData.quantity}
              onChange={(e) => setFormData((prev) => ({ ...prev, quantity: e.target.value }))}
              placeholder="e.g., 100"
            />
          </div>
        </div>
      </div>
    )}

    <DialogFooter className="mt-2">
      <Button type="submit" variant="hero" disabled={submitting}>
        {submitting ? "Saving..." : submitLabel}
      </Button>
    </DialogFooter>
  </form>
);

const emptyMedicineForm = {
  name: "",
  manufacturer: "",
  category: "",
  price: "",
  minStockLevel: "10",
  unit: "",
  description: "",
  requiresPrescription: false,
  batchNumber: "",
  expiryDate: "",
  quantity: "",
};

const Admin = () => {
  const { medicines, addMedicine, updateMedicine, deleteMedicine, categories } = useMedicines();
  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [editingMedicine, setEditingMedicine] = useState(null);
  const [deletingMedicine, setDeletingMedicine] = useState(null);
  const [formData, setFormData] = useState(emptyMedicineForm);
  const [submitting, setSubmitting] = useState(false);

  // Staff tab state
  const [staffList, setStaffList] = useState([]);
  const [staffLoading, setStaffLoading] = useState(false);
  const [isStaffDialogOpen, setIsStaffDialogOpen] = useState(false);
  const [staffForm, setStaffForm] = useState({ name: "", email: "", phone: "", password: "" });
  const [staffSubmitting, setStaffSubmitting] = useState(false);

  const loadStaff = async () => {
    setStaffLoading(true);
    try {
      const data = await api.listStaff();
      setStaffList(data);
    } catch (err) {
      toast({ title: "Failed to load staff", description: err.message, variant: "destructive" });
    } finally {
      setStaffLoading(false);
    }
  };

  useEffect(() => {
    loadStaff();
  }, []);

  const resetForm = () => setFormData(emptyMedicineForm);

  const validateForm = () => {
    if (!formData.name.trim() || !formData.manufacturer.trim() || !formData.category || !formData.unit.trim() || formData.price === "") {
      return "Please fill in all required medicine fields.";
    }
    const price = Number(formData.price);
    const minLevel = Number(formData.minStockLevel);
    if (Number.isNaN(price) || price < 0) return "Price must be a non-negative number.";
    if (Number.isNaN(minLevel) || !Number.isInteger(minLevel) || minLevel < 0) {
      return "Minimum stock level must be a non-negative whole number.";
    }
    return "";
  };

  const handleAdd = async () => {
    const errMsg = validateForm();
    if (errMsg) {
      toast({ title: "Invalid input", description: errMsg, variant: "destructive" });
      return;
    }

    const payload = {
      name: formData.name,
      manufacturer: formData.manufacturer,
      category: formData.category,
      price: Number(formData.price),
      minStockLevel: Number(formData.minStockLevel),
      unit: formData.unit,
      description: formData.description,
      requiresPrescription: formData.requiresPrescription,
    };

    if (formData.batchNumber || formData.expiryDate || formData.quantity) {
      payload.initialBatch = {
        batchNumber: formData.batchNumber,
        expiryDate: formData.expiryDate,
        quantity: formData.quantity,
      };
    }

    setSubmitting(true);
    try {
      await addMedicine(payload);
      toast({ title: "Medicine added", description: `${formData.name} has been added to the catalog.` });
      resetForm();
      setIsAddDialogOpen(false);
    } catch (err) {
      toast({ title: "Could not add medicine", description: err.message, variant: "destructive" });
    } finally {
      setSubmitting(false);
    }
  };

  const handleEdit = (medicine) => {
    setEditingMedicine(medicine);
    setFormData({
      name: medicine.name,
      manufacturer: medicine.manufacturer,
      category: medicine.category,
      price: String(medicine.price),
      minStockLevel: String(medicine.minStockLevel ?? 10),
      unit: medicine.unit,
      description: medicine.description || "",
      requiresPrescription: Boolean(medicine.requiresPrescription),
      batchNumber: "",
      expiryDate: "",
      quantity: "",
    });
    setIsEditDialogOpen(true);
  };

  const handleUpdate = async () => {
    if (!editingMedicine) return;
    const errMsg = validateForm();
    if (errMsg) {
      toast({ title: "Invalid input", description: errMsg, variant: "destructive" });
      return;
    }

    setSubmitting(true);
    try {
      await updateMedicine(editingMedicine._id, {
        name: formData.name,
        manufacturer: formData.manufacturer,
        category: formData.category,
        price: Number(formData.price),
        minStockLevel: Number(formData.minStockLevel),
        unit: formData.unit,
        description: formData.description,
        requiresPrescription: formData.requiresPrescription,
      });
      toast({ title: "Medicine updated", description: `${formData.name} has been updated.` });
      resetForm();
      setEditingMedicine(null);
      setIsEditDialogOpen(false);
    } catch (err) {
      toast({ title: "Could not update medicine", description: err.message, variant: "destructive" });
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleRx = async (medicine, checked) => {
    try {
      await updateMedicine(medicine._id, { requiresPrescription: checked });
      toast({
        title: "Prescription setting updated",
        description: `${medicine.name} is now ${checked ? "Prescription Required (Rx)" : "OTC (no prescription needed)"}.`,
      });
    } catch (err) {
      toast({ title: "Update failed", description: err.message, variant: "destructive" });
    }
  };

  const confirmDelete = async () => {
    if (!deletingMedicine) return;
    try {
      await deleteMedicine(deletingMedicine._id);
      toast({
        title: "Medicine removed",
        description: `${deletingMedicine.name} was hidden from the catalog. Past bills and stock history are preserved.`,
      });
    } catch (err) {
      toast({ title: "Delete failed", description: err.message, variant: "destructive" });
    } finally {
      setDeletingMedicine(null);
    }
  };

  const handleCreateStaff = async (e) => {
    e.preventDefault();
    setStaffSubmitting(true);
    try {
      const created = await api.createStaff(staffForm);
      setStaffList((prev) => [...prev, created]);
      setStaffForm({ name: "", email: "", phone: "", password: "" });
      setIsStaffDialogOpen(false);
      toast({ title: "Staff account created", description: `${created.name} (${created.email}) can now log in.` });
    } catch (err) {
      toast({ title: "Could not create staff", description: err.message, variant: "destructive" });
    } finally {
      setStaffSubmitting(false);
    }
  };

  const allCategories = [...new Set([...defaultCategories, ...categories])];

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <Header />

      <main className="flex-1">
        {/* Page Header */}
        <section className="hero-gradient py-12">
          <div className="container mx-auto px-4">
            <h1 className="font-display text-3xl md:text-4xl font-bold text-primary-foreground mb-2">
              Admin Panel
            </h1>
            <p className="text-primary-foreground/80">
              Manage your medicine catalog, prescription settings, and staff accounts
            </p>
          </div>
        </section>

        <section className="py-8">
          <div className="container mx-auto px-4">
            <Tabs defaultValue="medicines" className="space-y-6">
              <TabsList>
                <TabsTrigger value="medicines" className="gap-2">
                  <Package className="w-4 h-4" />
                  Medicines
                </TabsTrigger>
                <TabsTrigger value="staff" className="gap-2">
                  <Users className="w-4 h-4" />
                  Staff Accounts
                </TabsTrigger>
              </TabsList>

              {/* Medicines Tab */}
              <TabsContent value="medicines">
                <Card className="shadow-card">
                  <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                    <div>
                      <CardTitle className="font-display flex items-center gap-2">
                        <Package className="w-5 h-5" />
                        Medicine Inventory
                      </CardTitle>
                      <p className="text-sm text-muted-foreground mt-1">
                        {medicines.length} products in catalog
                      </p>
                    </div>
                    <Button
                      variant="hero"
                      onClick={() => {
                        resetForm();
                        setIsAddDialogOpen(true);
                      }}
                    >
                      <Plus className="w-4 h-4" />
                      Add Medicine
                    </Button>
                  </CardHeader>
                  <CardContent>
                    <div className="overflow-x-auto">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Name</TableHead>
                            <TableHead>Manufacturer</TableHead>
                            <TableHead>Category</TableHead>
                            <TableHead>Price</TableHead>
                            <TableHead>Usable Stock</TableHead>
                            <TableHead>Min Level</TableHead>
                            <TableHead>Unit</TableHead>
                            <TableHead>Rx Required</TableHead>
                            <TableHead className="text-right">Actions</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {medicines.map((medicine) => (
                            <TableRow key={medicine._id}>
                              <TableCell className="font-medium">{medicine.name}</TableCell>
                              <TableCell>{medicine.manufacturer}</TableCell>
                              <TableCell>{medicine.category}</TableCell>
                              <TableCell>{formatCurrency(medicine.price)}</TableCell>
                              <TableCell>
                                <div className="flex items-center gap-2">
                                  <span>{medicine.usableStock}</span>
                                  {medicine.isLowStock && (
                                    <Badge variant="warning" className="text-[10px]">
                                      Low
                                    </Badge>
                                  )}
                                </div>
                              </TableCell>
                              <TableCell>{medicine.minStockLevel ?? 10}</TableCell>
                              <TableCell>{medicine.unit}</TableCell>
                              <TableCell>
                                <div className="flex items-center gap-2">
                                  <Switch
                                    checked={Boolean(medicine.requiresPrescription)}
                                    onCheckedChange={(checked) => handleToggleRx(medicine, checked)}
                                    aria-label={`Toggle prescription requirement for ${medicine.name}`}
                                  />
                                  <span className="text-xs text-muted-foreground">
                                    {medicine.requiresPrescription ? "Rx" : "OTC"}
                                  </span>
                                </div>
                              </TableCell>
                              <TableCell className="text-right">
                                <div className="flex justify-end gap-1">
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    onClick={() => handleEdit(medicine)}
                                    aria-label={`Edit ${medicine.name}`}
                                  >
                                    <Pencil className="w-4 h-4" />
                                  </Button>
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    className="text-destructive hover:text-destructive hover:bg-destructive/10"
                                    onClick={() => setDeletingMedicine(medicine)}
                                    aria-label={`Delete ${medicine.name}`}
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </Button>
                                </div>
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  </CardContent>
                </Card>
              </TabsContent>

              {/* Staff Tab */}
              <TabsContent value="staff">
                <Card className="shadow-card">
                  <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                    <div>
                      <CardTitle className="font-display flex items-center gap-2">
                        <Users className="w-5 h-5" />
                        Staff Accounts
                      </CardTitle>
                      <p className="text-sm text-muted-foreground mt-1">
                        {staffList.length} staff member(s)
                      </p>
                    </div>
                    <Button variant="hero" onClick={() => setIsStaffDialogOpen(true)}>
                      <Plus className="w-4 h-4" />
                      Create Staff Account
                    </Button>
                  </CardHeader>
                  <CardContent>
                    {staffLoading ? (
                      <p className="text-center py-8 text-muted-foreground">Loading staff...</p>
                    ) : (
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Name</TableHead>
                            <TableHead>Email</TableHead>
                            <TableHead>Phone</TableHead>
                            <TableHead>Created</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {staffList.map((staff) => (
                            <TableRow key={staff._id}>
                              <TableCell className="font-medium">{staff.name}</TableCell>
                              <TableCell>{staff.email}</TableCell>
                              <TableCell>{staff.phone || "—"}</TableCell>
                              <TableCell>{formatDate(staff.createdAt)}</TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    )}
                  </CardContent>
                </Card>
              </TabsContent>
            </Tabs>
          </div>
        </section>
      </main>

      {/* Add Medicine Dialog */}
      <Dialog open={isAddDialogOpen} onOpenChange={setIsAddDialogOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="font-display">Add New Medicine</DialogTitle>
            <DialogDescription>
              Add a new medicine to your catalog. Fill in all required fields.
            </DialogDescription>
          </DialogHeader>
          <MedicineFormFields
            formData={formData}
            setFormData={setFormData}
            allCategories={allCategories}
            includeInitialBatch
            onSubmit={handleAdd}
            submitLabel="Add Medicine"
            submitting={submitting}
          />
        </DialogContent>
      </Dialog>

      {/* Edit Medicine Dialog */}
      <Dialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="font-display">Edit Medicine</DialogTitle>
            <DialogDescription>
              Update medicine details, price, minimum stock level, and Rx flag.
            </DialogDescription>
          </DialogHeader>
          <MedicineFormFields
            formData={formData}
            setFormData={setFormData}
            allCategories={allCategories}
            includeInitialBatch={false}
            onSubmit={handleUpdate}
            submitLabel="Update Medicine"
            submitting={submitting}
          />
        </DialogContent>
      </Dialog>

      {/* Soft Delete Confirmation */}
      <AlertDialog open={Boolean(deletingMedicine)} onOpenChange={(open) => !open && setDeletingMedicine(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove {deletingMedicine?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              This hides the medicine from the catalog and prevents new orders. Past bills and stock change history will remain preserved.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={confirmDelete} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Remove Medicine
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Create Staff Dialog */}
      <Dialog open={isStaffDialogOpen} onOpenChange={setIsStaffDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display">Create Staff Account</DialogTitle>
            <DialogDescription>
              Staff can review prescriptions, approve/reject orders, bill orders, and view inventory.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateStaff} className="space-y-4 py-2">
            <div className="space-y-2">
              <Label htmlFor="staff-name">Full Name *</Label>
              <Input
                id="staff-name"
                value={staffForm.name}
                onChange={(e) => setStaffForm((p) => ({ ...p, name: e.target.value }))}
                placeholder="e.g., Karthik S"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="staff-email">Email *</Label>
              <Input
                id="staff-email"
                type="email"
                value={staffForm.email}
                onChange={(e) => setStaffForm((p) => ({ ...p, email: e.target.value }))}
                placeholder="staff2@sridurgapharmacy.local"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="staff-phone">Phone</Label>
              <Input
                id="staff-phone"
                value={staffForm.phone}
                onChange={(e) => setStaffForm((p) => ({ ...p, phone: e.target.value }))}
                placeholder="+91 98765 00000"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="staff-password">Initial Password *</Label>
              <Input
                id="staff-password"
                type="password"
                value={staffForm.password}
                onChange={(e) => setStaffForm((p) => ({ ...p, password: e.target.value }))}
                placeholder="Minimum 6 characters"
              />
            </div>
            <DialogFooter>
              <Button type="submit" variant="hero" disabled={staffSubmitting}>
                {staffSubmitting ? "Creating..." : "Create Staff"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Footer />
    </div>
  );
};

export default Admin;
