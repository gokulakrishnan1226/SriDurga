import bcrypt from "bcryptjs";
import crypto from "crypto";
import { env } from "../config/env.js";
import { isBatchExpired } from "../utils/expiry.js";

function uid(prefix) {
  return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
}

function daysFromNow(days) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString();
}

function dateOnlyFromNow(days) {
  return daysFromNow(days).slice(0, 10);
}

class MemoryStore {
  constructor() {
    this.users = [];
    this.medicines = [];
    this.batches = [];
    this.stockMovements = [];
    this.prescriptions = [];
    this.orders = [];
    this.orderSeq = 1;
    this.billingLock = new Set(); // Per-order in-memory guard for atomic billing simulation
  }

  async resetAndSeed({ seedAdmin = env.SEED_ADMIN_EMAIL && env.SEED_ADMIN_PASSWORD ? {
    name: env.SEED_ADMIN_NAME,
    email: env.SEED_ADMIN_EMAIL,
    password: env.SEED_ADMIN_PASSWORD,
  } : null } = {}) {
    this.users = [];
    this.medicines = [];
    this.batches = [];
    this.stockMovements = [];
    this.prescriptions = [];
    this.orders = [];
    this.orderSeq = 1;
    this.billingLock.clear();

    let adminId = null;
    if (seedAdmin && seedAdmin.email && seedAdmin.password) {
      const passwordHash = await bcrypt.hash(seedAdmin.password, 10);
      const adminUser = {
        _id: uid("usr-admin"),
        name: seedAdmin.name || "Store Admin",
        email: seedAdmin.email.trim().toLowerCase(),
        passwordHash,
        role: "admin",
        phone: "",
        createdBy: null,
        createdAt: daysFromNow(-60),
      };
      this.users.push(adminUser);
      adminId = adminUser._id;
    }

    // Exact 8 medicines from original backend/DataInitializer.java
    const seedMedicines = [
      { _id: "med-1", name: "Paracetamol 500mg", manufacturer: "Sun Pharma", category: "Pain Relief", price: 45, unit: "Strip of 10", description: "For fever and mild pain relief", requiresPrescription: false, minStockLevel: 10 },
      { _id: "med-2", name: "Amoxicillin 250mg", manufacturer: "Cipla", category: "Antibiotics", price: 120, unit: "Strip of 10", description: "Broad-spectrum antibiotic", requiresPrescription: true, minStockLevel: 10 },
      { _id: "med-3", name: "Omeprazole 20mg", manufacturer: "Dr. Reddy's", category: "Gastric", price: 85, unit: "Strip of 15", description: "For acidity and ulcers", requiresPrescription: false, minStockLevel: 10 },
      { _id: "med-4", name: "Cetirizine 10mg", manufacturer: "Lupin", category: "Allergy", price: 35, unit: "Strip of 10", description: "Antihistamine for allergies", requiresPrescription: false, minStockLevel: 10 },
      { _id: "med-5", name: "Metformin 500mg", manufacturer: "USV", category: "Diabetes", price: 55, unit: "Strip of 10", description: "For type 2 diabetes management", requiresPrescription: true, minStockLevel: 10 },
      { _id: "med-6", name: "Azithromycin 500mg", manufacturer: "Zydus", category: "Antibiotics", price: 180, unit: "Strip of 3", description: "Macrolide antibiotic", requiresPrescription: true, minStockLevel: 10 },
      { _id: "med-7", name: "Pantoprazole 40mg", manufacturer: "Mankind", category: "Gastric", price: 95, unit: "Strip of 10", description: "Proton pump inhibitor", requiresPrescription: false, minStockLevel: 10 },
      { _id: "med-8", name: "Vitamin D3 60000 IU", manufacturer: "Abbott", category: "Vitamins", price: 120, unit: "Pack of 4", description: "Weekly vitamin D supplement", requiresPrescription: false, minStockLevel: 10 },
    ];

    for (const m of seedMedicines) {
      this.medicines.push({ ...m, isDeleted: false, createdAt: daysFromNow(-60), updatedAt: daysFromNow(-60) });
    }

    const seedBatches = [
      { _id: "bat-1-exp", medicineId: "med-1", batchNumber: "PARA-EXP01", expiryDate: dateOnlyFromNow(-30), quantity: 30, createdAt: daysFromNow(-300) },
      { _id: "bat-1-a", medicineId: "med-1", batchNumber: "PARA-26A", expiryDate: dateOnlyFromNow(60), quantity: 100, createdAt: daysFromNow(-60) },
      { _id: "bat-1-b", medicineId: "med-1", batchNumber: "PARA-27B", expiryDate: dateOnlyFromNow(360), quantity: 400, createdAt: daysFromNow(-30) },
      { _id: "bat-2-a", medicineId: "med-2", batchNumber: "AMOX-26A", expiryDate: dateOnlyFromNow(90), quantity: 12, createdAt: daysFromNow(-60) },
      { _id: "bat-3-a", medicineId: "med-3", batchNumber: "OMEP-26A", expiryDate: dateOnlyFromNow(240), quantity: 400, createdAt: daysFromNow(-60) },
      { _id: "bat-4-a", medicineId: "med-4", batchNumber: "CETI-26A", expiryDate: dateOnlyFromNow(300), quantity: 600, createdAt: daysFromNow(-60) },
      { _id: "bat-5-a", medicineId: "med-5", batchNumber: "METF-26A", expiryDate: dateOnlyFromNow(270), quantity: 450, createdAt: daysFromNow(-60) },
      { _id: "bat-6-a", medicineId: "med-6", batchNumber: "AZIT-26A", expiryDate: dateOnlyFromNow(75), quantity: 8, createdAt: daysFromNow(-60) },
      { _id: "bat-7-a", medicineId: "med-7", batchNumber: "PANT-26A", expiryDate: dateOnlyFromNow(330), quantity: 350, createdAt: daysFromNow(-60) },
      { _id: "bat-8-a", medicineId: "med-8", batchNumber: "VITD-26A", expiryDate: dateOnlyFromNow(400), quantity: 250, createdAt: daysFromNow(-60) },
    ];

    for (const b of seedBatches) {
      this.batches.push({ ...b, updatedAt: b.createdAt });
      this.stockMovements.push({
        _id: uid("mov"),
        medicineId: b.medicineId,
        batchId: b._id,
        batchNumber: b.batchNumber,
        change: b.quantity,
        quantityBefore: 0,
        quantityAfter: b.quantity,
        reason: "INITIAL_STOCK",
        note: "Initial seed batch",
        orderId: null,
        performedBy: adminId || "system",
        performedAt: b.createdAt,
      });
    }
  }

  sanitizeUser(user) {
    if (!user) return null;
    const { passwordHash: _passwordHash, ...safe } = user;
    return safe;
  }

  findUserById(id) {
    return this.users.find((u) => u._id === id) || null;
  }

  findUserByEmail(email) {
    const clean = (email || "").trim().toLowerCase();
    return this.users.find((u) => u.email === clean) || null;
  }

  createUser({ name, email, phone = "", passwordHash, role, createdBy = null }) {
    const now = new Date().toISOString();
    const user = {
      _id: uid(role === "admin" ? "usr-admin" : role === "staff" ? "usr-staff" : "usr-cust"),
      name: name.trim(),
      email: email.trim().toLowerCase(),
      phone: phone.trim(),
      passwordHash,
      role,
      createdBy,
      createdAt: now,
      updatedAt: now,
    };
    this.users.push(user);
    return user;
  }

  computeStockForMedicine(medicineId) {
    const batches = this.batches
      .filter((b) => b.medicineId === medicineId)
      .map((b) => ({ ...b, isExpired: isBatchExpired(b.expiryDate) }))
      .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate) || a._id.localeCompare(b._id));

    let usableStock = 0;
    let expiredStock = 0;
    for (const b of batches) {
      if (b.isExpired) expiredStock += b.quantity;
      else usableStock += b.quantity;
    }
    return { batches, usableStock, expiredStock };
  }

  enrichMedicine(med) {
    const { usableStock, expiredStock } = this.computeStockForMedicine(med._id);
    return {
      ...med,
      usableStock,
      expiredStock,
      isLowStock: usableStock <= med.minStockLevel,
    };
  }

  enrichOrder(order) {
    const customer = this.findUserById(order.customerId);
    const prescription = order.prescriptionId
      ? this.prescriptions.find((p) => p._id === order.prescriptionId) || null
      : null;
    const approvedByUser = order.approvedBy ? this.findUserById(order.approvedBy) : null;
    const rejectedByUser = order.rejectedBy ? this.findUserById(order.rejectedBy) : null;
    const billedByUser = order.billedBy ? this.findUserById(order.billedBy) : null;

    return {
      ...order,
      customer: customer
        ? { _id: customer._id, name: customer.name, email: customer.email, phone: customer.phone }
        : null,
      prescription: prescription
        ? {
            _id: prescription._id,
            originalFilename: prescription.originalFilename,
            mimeType: prescription.mimeType,
            status: prescription.status,
            rejectionReason: prescription.rejectionReason,
            reviewedAt: prescription.reviewedAt,
            fileUrl: `/api/prescriptions/${prescription._id}/file`,
          }
        : null,
      approvedByUser: approvedByUser ? { _id: approvedByUser._id, name: approvedByUser.name } : null,
      rejectedByUser: rejectedByUser ? { _id: rejectedByUser._id, name: rejectedByUser.name } : null,
      billedByUser: billedByUser ? { _id: billedByUser._id, name: billedByUser.name } : null,
    };
  }

  computeBillPreview(order) {
    const itemPreviews = [];
    const lowStockWarnings = [];
    let canBill = order.status === "Approved";
    const blockers = [];

    if (order.status !== "Approved") {
      blockers.push(`Order must be Approved before billing (current status: ${order.status}).`);
    }

    if (order.requiresPrescription) {
      const rx = this.prescriptions.find((p) => p._id === order.prescriptionId);
      if (!rx || rx.status !== "Approved") {
        canBill = false;
        blockers.push("Prescription must be approved before billing.");
      }
    }

    for (const item of order.items) {
      const med = this.medicines.find((m) => m._id === item.medicineId);
      const minStockLevel = med ? med.minStockLevel : 10;
      const validBatches = this.batches
        .filter((b) => b.medicineId === item.medicineId && b.quantity > 0 && !isBatchExpired(b.expiryDate))
        .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate) || a._id.localeCompare(b._id));

      const available = validBatches.reduce((sum, b) => sum + b.quantity, 0);
      let remaining = item.quantity;
      const allocations = [];

      for (const b of validBatches) {
        if (remaining <= 0) break;
        const take = Math.min(b.quantity, remaining);
        allocations.push({
          batchId: b._id,
          batchNumber: b.batchNumber,
          expiryDate: b.expiryDate,
          quantity: take,
        });
        remaining -= take;
      }

      const sufficient = remaining === 0;
      if (!sufficient) {
        canBill = false;
        blockers.push(
          `Insufficient usable (non-expired) stock for ${item.name}: need ${item.quantity}, available ${available}.`,
        );
      }

      const remainingAfterBill = Math.max(0, available - item.quantity);
      if (available <= minStockLevel || remainingAfterBill <= minStockLevel) {
        lowStockWarnings.push({
          medicineId: item.medicineId,
          name: item.name,
          availableBefore: available,
          remainingQuantity: remainingAfterBill,
          minStockLevel,
        });
      }

      itemPreviews.push({
        medicineId: item.medicineId,
        name: item.name,
        requestedQuantity: item.quantity,
        availableBefore: available,
        remainingAfterBill,
        minStockLevel,
        sufficient,
        allocations,
      });
    }

    return {
      orderId: order._id,
      orderNumber: order.orderNumber,
      canBill,
      blockers,
      items: itemPreviews,
      lowStockWarnings,
    };
  }

  newId(prefix) {
    return uid(prefix);
  }

  nextOrderNumber() {
    const year = new Date().getFullYear();
    return `ORD-${year}-${String(this.orderSeq++).padStart(4, "0")}`;
  }
}

export const store = new MemoryStore();
