import { createSeedState } from "./seedData";
import { isBatchExpired } from "@/lib/expiry";

const STORAGE_KEY = "sdp_phase1_mock_state_v1";

export class ApiError extends Error {
  constructor(status, code, message, details = null) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    // Fallback to fresh seed if storage is unavailable or corrupted
  }
  const seed = createSeedState();
  saveState(seed);
  return seed;
}

function saveState(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore quota errors in Phase 1 mock
  }
}

function uid(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function sanitizeUser(user) {
  if (!user) return null;
  const { password: _password, ...safe } = user;
  return safe;
}

function getCurrentUser(state) {
  if (!state.sessionUserId) return null;
  return state.users.find((u) => u._id === state.sessionUserId) || null;
}

function requireAuth(state) {
  const user = getCurrentUser(state);
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "Please log in to continue.");
  return user;
}

function requireRole(state, roles) {
  const user = requireAuth(state);
  if (!roles.includes(user.role)) {
    throw new ApiError(403, "FORBIDDEN", "You do not have permission to perform this action.");
  }
  return user;
}

function computeStockForMedicine(state, medicineId) {
  const batches = state.batches
    .filter((b) => b.medicineId === medicineId)
    .map((b) => ({ ...b, isExpired: isBatchExpired(b.expiryDate) }))
    .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));

  let usableStock = 0;
  let expiredStock = 0;
  for (const b of batches) {
    if (b.isExpired) expiredStock += b.quantity;
    else usableStock += b.quantity;
  }
  return { batches, usableStock, expiredStock };
}

function enrichMedicine(state, med) {
  const { usableStock, expiredStock } = computeStockForMedicine(state, med._id);
  return {
    ...med,
    usableStock,
    expiredStock,
    isLowStock: usableStock <= med.minStockLevel,
  };
}

function enrichOrder(state, order) {
  const customer = state.users.find((u) => u._id === order.customerId);
  const prescription = order.prescriptionId
    ? state.prescriptions.find((p) => p._id === order.prescriptionId) || null
    : null;
  const approvedByUser = order.approvedBy ? state.users.find((u) => u._id === order.approvedBy) : null;
  const rejectedByUser = order.rejectedBy ? state.users.find((u) => u._id === order.rejectedBy) : null;
  const billedByUser = order.billedBy ? state.users.find((u) => u._id === order.billedBy) : null;

  return {
    ...order,
    customer: customer ? { _id: customer._id, name: customer.name, email: customer.email, phone: customer.phone } : null,
    prescription: prescription
      ? {
          _id: prescription._id,
          originalFilename: prescription.originalFilename,
          mimeType: prescription.mimeType,
          status: prescription.status,
          rejectionReason: prescription.rejectionReason,
          reviewedAt: prescription.reviewedAt,
          dataUrl: prescription.dataUrl,
        }
      : null,
    approvedByUser: approvedByUser ? { _id: approvedByUser._id, name: approvedByUser.name } : null,
    rejectedByUser: rejectedByUser ? { _id: rejectedByUser._id, name: rejectedByUser.name } : null,
    billedByUser: billedByUser ? { _id: billedByUser._id, name: billedByUser.name } : null,
  };
}

function computeBillPreview(state, order) {
  const itemPreviews = [];
  const lowStockWarnings = [];
  let canBill = order.status === "Approved";
  const blockers = [];

  if (order.status !== "Approved") {
    blockers.push(`Order must be Approved before billing (current status: ${order.status}).`);
  }

  if (order.requiresPrescription) {
    const rx = state.prescriptions.find((p) => p._id === order.prescriptionId);
    if (!rx || rx.status !== "Approved") {
      canBill = false;
      blockers.push("Prescription must be approved before billing.");
    }
  }

  for (const item of order.items) {
    const med = state.medicines.find((m) => m._id === item.medicineId);
    const minStockLevel = med ? med.minStockLevel : 10;
    const validBatches = state.batches
      .filter((b) => b.medicineId === item.medicineId && b.quantity > 0 && !isBatchExpired(b.expiryDate))
      .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate) || a._id.localeCompare(b._id));

    const available = validBatches.reduce((sum, b) => sum + b.quantity, 0);
    let remainingToAllocate = item.quantity;
    const allocations = [];

    for (const b of validBatches) {
      if (remainingToAllocate <= 0) break;
      const take = Math.min(b.quantity, remainingToAllocate);
      allocations.push({
        batchId: b._id,
        batchNumber: b.batchNumber,
        expiryDate: b.expiryDate,
        quantity: take,
      });
      remainingToAllocate -= take;
    }

    const sufficient = remainingToAllocate === 0;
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

  return { orderId: order._id, orderNumber: order.orderNumber, canBill, blockers, items: itemPreviews, lowStockWarnings };
}

function validateMedicineInput(body, isCreate = true) {
  const name = (body.name ?? "").trim();
  const manufacturer = (body.manufacturer ?? "").trim();
  const category = (body.category ?? "").trim();
  const unit = (body.unit ?? "").trim();
  const price = Number(body.price);
  const minStockLevel = body.minStockLevel === undefined || body.minStockLevel === "" ? 10 : Number(body.minStockLevel);

  if (isCreate || body.name !== undefined) {
    if (!name) throw new ApiError(400, "VALIDATION_ERROR", "Medicine name is required.");
  }
  if (isCreate || body.manufacturer !== undefined) {
    if (!manufacturer) throw new ApiError(400, "VALIDATION_ERROR", "Manufacturer is required.");
  }
  if (isCreate || body.category !== undefined) {
    if (!category) throw new ApiError(400, "VALIDATION_ERROR", "Category is required.");
  }
  if (isCreate || body.unit !== undefined) {
    if (!unit) throw new ApiError(400, "VALIDATION_ERROR", "Unit is required.");
  }
  if (isCreate || body.price !== undefined) {
    if (Number.isNaN(price) || price < 0) {
      throw new ApiError(400, "VALIDATION_ERROR", "Price must be a non-negative number.");
    }
  }
  if (Number.isNaN(minStockLevel) || !Number.isInteger(minStockLevel) || minStockLevel < 0) {
    throw new ApiError(400, "VALIDATION_ERROR", "Minimum stock level must be a non-negative whole number.");
  }

  return { name, manufacturer, category, unit, price, minStockLevel };
}

export const mockApi = {
  resetMockState() {
    const seed = createSeedState();
    saveState(seed);
    return seed;
  },

  // --- Auth ---
  async register({ name, email, phone, password }) {
    const state = loadState();
    const cleanEmail = (email || "").trim().toLowerCase();
    const cleanName = (name || "").trim();
    if (!cleanName) throw new ApiError(400, "VALIDATION_ERROR", "Full name is required.");
    if (!cleanEmail || !cleanEmail.includes("@")) throw new ApiError(400, "VALIDATION_ERROR", "A valid email is required.");
    if (!password || password.length < 6) throw new ApiError(400, "VALIDATION_ERROR", "Password must be at least 6 characters.");
    if (state.users.some((u) => u.email === cleanEmail)) {
      throw new ApiError(409, "DUPLICATE_EMAIL", "An account with this email already exists.");
    }
    const newUser = {
      _id: uid("usr-cust"),
      name: cleanName,
      email: cleanEmail,
      phone: (phone || "").trim(),
      password,
      role: "customer", // Always customer on public registration
      createdBy: null,
      createdAt: new Date().toISOString(),
    };
    state.users.push(newUser);
    state.sessionUserId = newUser._id;
    saveState(state);
    return { user: sanitizeUser(newUser) };
  },

  async login({ email, password }) {
    const state = loadState();
    const cleanEmail = (email || "").trim().toLowerCase();
    const user = state.users.find((u) => u.email === cleanEmail);
    if (!user || user.password !== password) {
      throw new ApiError(401, "INVALID_CREDENTIALS", "Invalid email or password.");
    }
    state.sessionUserId = user._id;
    saveState(state);
    return { user: sanitizeUser(user) };
  },

  async logout() {
    const state = loadState();
    state.sessionUserId = null;
    saveState(state);
    return { ok: true };
  },

  async me() {
    const state = loadState();
    const user = getCurrentUser(state);
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "Not authenticated.");
    return { user: sanitizeUser(user) };
  },

  // --- Admin Staff ---
  async listStaff() {
    const state = loadState();
    requireRole(state, ["admin"]);
    return state.users.filter((u) => u.role === "staff").map(sanitizeUser);
  },

  async createStaff({ name, email, phone, password }) {
    const state = loadState();
    const admin = requireRole(state, ["admin"]);
    const cleanName = (name || "").trim();
    const cleanEmail = (email || "").trim().toLowerCase();
    if (!cleanName) throw new ApiError(400, "VALIDATION_ERROR", "Staff name is required.");
    if (!cleanEmail || !cleanEmail.includes("@")) throw new ApiError(400, "VALIDATION_ERROR", "A valid email is required.");
    if (!password || password.length < 6) throw new ApiError(400, "VALIDATION_ERROR", "Password must be at least 6 characters.");
    if (state.users.some((u) => u.email === cleanEmail)) {
      throw new ApiError(409, "DUPLICATE_EMAIL", "An account with this email already exists.");
    }
    const staff = {
      _id: uid("usr-staff"),
      name: cleanName,
      email: cleanEmail,
      phone: (phone || "").trim(),
      password,
      role: "staff",
      createdBy: admin._id,
      createdAt: new Date().toISOString(),
    };
    state.users.push(staff);
    saveState(state);
    return sanitizeUser(staff);
  },

  // --- Medicines ---
  async getMedicines({ search = "", category = "" } = {}) {
    const state = loadState();
    const q = search.trim().toLowerCase();
    return state.medicines
      .filter((m) => !m.isDeleted)
      .filter((m) => {
        const matchesSearch =
          !q || m.name.toLowerCase().includes(q) || m.manufacturer.toLowerCase().includes(q);
        const matchesCat = !category || category === "All" || m.category === category;
        return matchesSearch && matchesCat;
      })
      .map((m) => enrichMedicine(state, m));
  },

  async getMedicineById(id) {
    const state = loadState();
    const med = state.medicines.find((m) => m._id === id && !m.isDeleted);
    if (!med) throw new ApiError(404, "NOT_FOUND", "Medicine not found.");
    return enrichMedicine(state, med);
  },

  async createMedicine(body) {
    const state = loadState();
    const admin = requireRole(state, ["admin"]);
    const validated = validateMedicineInput(body, true);

    const med = {
      _id: uid("med"),
      ...validated,
      description: (body.description || "").trim(),
      requiresPrescription: Boolean(body.requiresPrescription),
      isDeleted: false,
      createdAt: new Date().toISOString(),
    };
    state.medicines.push(med);

    // Optional initial batch
    if (body.initialBatch && (body.initialBatch.batchNumber || body.initialBatch.quantity)) {
      const qty = Number(body.initialBatch.quantity);
      const batchNumber = (body.initialBatch.batchNumber || "").trim().toUpperCase();
      const expiryDate = (body.initialBatch.expiryDate || "").trim();
      if (!batchNumber || !expiryDate || Number.isNaN(qty) || !Number.isInteger(qty) || qty < 0) {
        throw new ApiError(400, "VALIDATION_ERROR", "Initial batch requires batch number, expiry date, and non-negative whole quantity.");
      }
      const batch = {
        _id: uid("bat"),
        medicineId: med._id,
        batchNumber,
        expiryDate,
        quantity: qty,
        createdAt: new Date().toISOString(),
      };
      state.batches.push(batch);
      if (qty > 0) {
        state.stockMovements.unshift({
          _id: uid("mov"),
          medicineId: med._id,
          batchId: batch._id,
          batchNumber: batch.batchNumber,
          change: qty,
          quantityBefore: 0,
          quantityAfter: qty,
          reason: "INITIAL_STOCK",
          note: "Initial stock on medicine creation",
          orderId: null,
          performedBy: admin._id,
          performedAt: new Date().toISOString(),
        });
      }
    }

    saveState(state);
    return enrichMedicine(state, med);
  },

  async updateMedicine(id, body) {
    const state = loadState();
    requireRole(state, ["admin"]);
    const med = state.medicines.find((m) => m._id === id && !m.isDeleted);
    if (!med) throw new ApiError(404, "NOT_FOUND", "Medicine not found.");

    const validated = validateMedicineInput({ ...med, ...body }, false);
    if (body.name !== undefined) med.name = validated.name;
    if (body.manufacturer !== undefined) med.manufacturer = validated.manufacturer;
    if (body.category !== undefined) med.category = validated.category;
    if (body.unit !== undefined) med.unit = validated.unit;
    if (body.price !== undefined) med.price = validated.price;
    if (body.minStockLevel !== undefined) med.minStockLevel = validated.minStockLevel;
    if (body.description !== undefined) med.description = (body.description || "").trim();
    if (body.requiresPrescription !== undefined) med.requiresPrescription = Boolean(body.requiresPrescription);
    med.updatedAt = new Date().toISOString();

    saveState(state);
    return enrichMedicine(state, med);
  },

  async deleteMedicine(id) {
    const state = loadState();
    requireRole(state, ["admin"]);
    const med = state.medicines.find((m) => m._id === id && !m.isDeleted);
    if (!med) throw new ApiError(404, "NOT_FOUND", "Medicine not found.");
    med.isDeleted = true;
    med.updatedAt = new Date().toISOString();
    saveState(state);
    return { ok: true, id };
  },

  // --- Inventory ---
  async getInventory() {
    const state = loadState();
    requireRole(state, ["admin", "staff"]);
    return state.medicines
      .filter((m) => !m.isDeleted)
      .map((m) => {
        const { batches, usableStock, expiredStock } = computeStockForMedicine(state, m._id);
        return {
          ...m,
          usableStock,
          expiredStock,
          isLowStock: usableStock <= m.minStockLevel,
          batches,
        };
      });
  },

  async getLowStock() {
    const all = await this.getInventory();
    return all.filter((m) => m.isLowStock);
  },

  async getStockMovements({ medicineId = "", reason = "" } = {}) {
    const state = loadState();
    requireRole(state, ["admin", "staff"]);
    return state.stockMovements
      .filter((mv) => (!medicineId || mv.medicineId === medicineId) && (!reason || mv.reason === reason))
      .sort((a, b) => b.performedAt.localeCompare(a.performedAt))
      .map((mv) => {
        const med = state.medicines.find((m) => m._id === mv.medicineId);
        const actor = state.users.find((u) => u._id === mv.performedBy);
        const order = mv.orderId ? state.orders.find((o) => o._id === mv.orderId) : null;
        return {
          ...mv,
          medicineName: med ? med.name : "Deleted Medicine",
          performedByName: actor ? actor.name : "Unknown",
          performedByRole: actor ? actor.role : "",
          orderNumber: order ? order.orderNumber : null,
        };
      });
  },

  async addBatch(medicineId, { batchNumber, expiryDate, quantity, note = "" }) {
    const state = loadState();
    const admin = requireRole(state, ["admin"]);
    const med = state.medicines.find((m) => m._id === medicineId && !m.isDeleted);
    if (!med) throw new ApiError(404, "NOT_FOUND", "Medicine not found.");

    const cleanBatch = (batchNumber || "").trim().toUpperCase();
    const qty = Number(quantity);
    if (!cleanBatch) throw new ApiError(400, "VALIDATION_ERROR", "Batch number is required.");
    if (!expiryDate) throw new ApiError(400, "VALIDATION_ERROR", "Expiry date is required.");
    if (Number.isNaN(qty) || !Number.isInteger(qty) || qty < 0) {
      throw new ApiError(400, "VALIDATION_ERROR", "Quantity must be a non-negative whole number.");
    }
    if (state.batches.some((b) => b.medicineId === medicineId && b.batchNumber === cleanBatch)) {
      throw new ApiError(409, "DUPLICATE_BATCH", `Batch ${cleanBatch} already exists for ${med.name}.`);
    }

    const batch = {
      _id: uid("bat"),
      medicineId,
      batchNumber: cleanBatch,
      expiryDate,
      quantity: qty,
      createdAt: new Date().toISOString(),
    };
    state.batches.push(batch);
    if (qty > 0) {
      state.stockMovements.unshift({
        _id: uid("mov"),
        medicineId,
        batchId: batch._id,
        batchNumber: cleanBatch,
        change: qty,
        quantityBefore: 0,
        quantityAfter: qty,
        reason: "BATCH_ADDED",
        note: (note || "New batch received").trim(),
        orderId: null,
        performedBy: admin._id,
        performedAt: new Date().toISOString(),
      });
    }
    saveState(state);
    return batch;
  },

  async correctBatch(batchId, { quantity, expiryDate, batchNumber, note }) {
    const state = loadState();
    const admin = requireRole(state, ["admin"]);
    const batch = state.batches.find((b) => b._id === batchId);
    if (!batch) throw new ApiError(404, "NOT_FOUND", "Batch not found.");

    const cleanNote = (note || "").trim();
    if (!cleanNote) {
      throw new ApiError(400, "VALIDATION_ERROR", "A reason / note is required for manual stock corrections.");
    }

    const qty = quantity === undefined ? batch.quantity : Number(quantity);
    if (Number.isNaN(qty) || !Number.isInteger(qty) || qty < 0) {
      throw new ApiError(400, "VALIDATION_ERROR", "Quantity cannot be negative and must be a whole number.");
    }

    const cleanBatch = batchNumber !== undefined ? batchNumber.trim().toUpperCase() : batch.batchNumber;
    if (!cleanBatch) throw new ApiError(400, "VALIDATION_ERROR", "Batch number is required.");
    if (
      cleanBatch !== batch.batchNumber &&
      state.batches.some((b) => b.medicineId === batch.medicineId && b.batchNumber === cleanBatch && b._id !== batchId)
    ) {
      throw new ApiError(409, "DUPLICATE_BATCH", `Batch ${cleanBatch} already exists for this medicine.`);
    }

    const quantityBefore = batch.quantity;
    batch.quantity = qty;
    batch.batchNumber = cleanBatch;
    if (expiryDate) batch.expiryDate = expiryDate;
    batch.updatedAt = new Date().toISOString();

    const change = qty - quantityBefore;
    if (change !== 0 || cleanNote) {
      state.stockMovements.unshift({
        _id: uid("mov"),
        medicineId: batch.medicineId,
        batchId: batch._id,
        batchNumber: batch.batchNumber,
        change,
        quantityBefore,
        quantityAfter: qty,
        reason: "MANUAL_CORRECTION",
        note: cleanNote,
        orderId: null,
        performedBy: admin._id,
        performedAt: new Date().toISOString(),
      });
    }

    saveState(state);
    return batch;
  },

  // --- Prescriptions ---
  async uploadPrescription(file) {
    const state = loadState();
    const user = requireRole(state, ["customer"]);
    if (!file) throw new ApiError(400, "VALIDATION_ERROR", "Prescription file is required.");
    const allowed = ["image/jpeg", "image/png", "application/pdf"];
    if (!allowed.includes(file.type)) {
      throw new ApiError(400, "VALIDATION_ERROR", "Only JPEG, PNG, or PDF prescriptions are allowed.");
    }
    if (file.size > 5 * 1024 * 1024) {
      throw new ApiError(400, "VALIDATION_ERROR", "Prescription file must be 5 MB or smaller.");
    }

    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new ApiError(500, "UPLOAD_ERROR", "Could not read file."));
      reader.readAsDataURL(file);
    });

    const rx = {
      _id: uid("rx"),
      customerId: user._id,
      orderId: null,
      originalFilename: file.name,
      mimeType: file.type,
      sizeBytes: file.size,
      dataUrl,
      status: "Pending",
      reviewedBy: null,
      reviewedAt: null,
      rejectionReason: "",
      createdAt: new Date().toISOString(),
    };
    state.prescriptions.push(rx);
    saveState(state);
    return rx;
  },

  async reviewPrescription(prescriptionId, { status, rejectionReason = "" }) {
    const state = loadState();
    const reviewer = requireRole(state, ["staff", "admin"]);
    const rx = state.prescriptions.find((p) => p._id === prescriptionId);
    if (!rx) throw new ApiError(404, "NOT_FOUND", "Prescription not found.");
    if (!["Approved", "Rejected"].includes(status)) {
      throw new ApiError(400, "VALIDATION_ERROR", "Status must be Approved or Rejected.");
    }
    if (rx.status !== "Pending") {
      throw new ApiError(409, "INVALID_STATE", `Prescription has already been ${rx.status.toLowerCase()}.`);
    }
    rx.status = status;
    rx.reviewedBy = reviewer._id;
    rx.reviewedAt = new Date().toISOString();
    rx.rejectionReason = status === "Rejected" ? rejectionReason.trim() : "";
    // 2-step rule: reviewing prescription does NOT auto-approve/reject the order!
    saveState(state);
    return rx;
  },

  // --- Orders & Billing ---
  async placeOrder({ items, prescriptionId = null }) {
    const state = loadState();
    const customer = requireRole(state, ["customer"]);
    if (!Array.isArray(items) || items.length === 0) {
      throw new ApiError(400, "VALIDATION_ERROR", "Order must contain at least one item.");
    }

    const orderItems = [];
    let requiresPrescription = false;
    let totalAmount = 0;

    for (const rawItem of items) {
      const qty = Number(rawItem.quantity);
      if (Number.isNaN(qty) || !Number.isInteger(qty) || qty < 1) {
        throw new ApiError(400, "VALIDATION_ERROR", "Each item quantity must be a whole number of at least 1.");
      }
      const med = state.medicines.find((m) => m._id === rawItem.medicineId && !m.isDeleted);
      if (!med) {
        throw new ApiError(404, "NOT_FOUND", "One or more medicines are no longer available.");
      }
      if (med.requiresPrescription) requiresPrescription = true;
      const lineTotal = med.price * qty;
      totalAmount += lineTotal;
      orderItems.push({
        medicineId: med._id,
        name: med.name,
        manufacturer: med.manufacturer,
        unit: med.unit,
        requiresPrescription: med.requiresPrescription,
        unitPrice: med.price, // Server-derived
        quantity: qty,
        lineTotal,
        allocations: [],
      });
    }

    let linkedRx = null;
    if (requiresPrescription) {
      if (!prescriptionId) {
        throw new ApiError(400, "PRESCRIPTION_REQUIRED", "A prescription upload is required for prescription medicines.");
      }
      linkedRx = state.prescriptions.find((p) => p._id === prescriptionId && p.customerId === customer._id);
      if (!linkedRx) {
        throw new ApiError(400, "INVALID_PRESCRIPTION", "Uploaded prescription not found for your account.");
      }
    }

    const year = new Date().getFullYear();
    const orderNumber = `ORD-${year}-${String(state.orderSeq++).padStart(4, "0")}`;
    const now = new Date().toISOString();

    const order = {
      _id: uid("ord"),
      orderNumber,
      customerId: customer._id,
      items: orderItems,
      requiresPrescription,
      prescriptionId: linkedRx ? linkedRx._id : null,
      status: "Placed",
      totalAmount,
      rejectionReason: "",
      approvedBy: null,
      approvedAt: null,
      rejectedBy: null,
      rejectedAt: null,
      billedBy: null,
      billedAt: null,
      lowStockWarnings: [],
      createdAt: now,
      updatedAt: now,
    };
    state.orders.unshift(order);
    if (linkedRx) linkedRx.orderId = order._id;
    // NOTE: Stock does NOT reduce when placing an order — only at billing!
    saveState(state);
    return enrichOrder(state, order);
  },

  async getMyOrders() {
    const state = loadState();
    const user = requireRole(state, ["customer"]);
    return state.orders
      .filter((o) => o.customerId === user._id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((o) => enrichOrder(state, o));
  },

  async getAllOrders({ status = "" } = {}) {
    const state = loadState();
    requireRole(state, ["staff", "admin"]);
    return state.orders
      .filter((o) => !status || status === "All" || o.status === status)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((o) => enrichOrder(state, o));
  },

  async getOrderById(id) {
    const state = loadState();
    const user = requireAuth(state);
    const order = state.orders.find((o) => o._id === id);
    if (!order) throw new ApiError(404, "NOT_FOUND", "Order not found.");
    if (user.role === "customer" && order.customerId !== user._id) {
      throw new ApiError(403, "FORBIDDEN", "You can only view your own orders.");
    }
    return enrichOrder(state, order);
  },

  async approveOrder(id) {
    const state = loadState();
    const staff = requireRole(state, ["staff", "admin"]);
    const order = state.orders.find((o) => o._id === id);
    if (!order) throw new ApiError(404, "NOT_FOUND", "Order not found.");
    if (order.status !== "Placed") {
      throw new ApiError(409, "INVALID_STATE", `Only Placed orders can be approved (current: ${order.status}).`);
    }
    if (order.requiresPrescription) {
      const rx = state.prescriptions.find((p) => p._id === order.prescriptionId);
      if (!rx || rx.status !== "Approved") {
        throw new ApiError(409, "PRESCRIPTION_NOT_APPROVED", "Approve the uploaded prescription before approving this order.");
      }
    }
    order.status = "Approved";
    order.approvedBy = staff._id;
    order.approvedAt = new Date().toISOString();
    order.updatedAt = order.approvedAt;
    saveState(state);
    return enrichOrder(state, order);
  },

  async rejectOrder(id, { rejectionReason = "" } = {}) {
    const state = loadState();
    const staff = requireRole(state, ["staff", "admin"]);
    const order = state.orders.find((o) => o._id === id);
    if (!order) throw new ApiError(404, "NOT_FOUND", "Order not found.");
    if (order.status !== "Placed") {
      throw new ApiError(409, "INVALID_STATE", `Only Placed orders can be rejected (current: ${order.status}).`);
    }
    order.status = "Rejected";
    order.rejectedBy = staff._id;
    order.rejectedAt = new Date().toISOString();
    order.rejectionReason = rejectionReason.trim();
    order.updatedAt = order.rejectedAt;
    saveState(state);
    return enrichOrder(state, order);
  },

  async getBillPreview(id) {
    const state = loadState();
    requireRole(state, ["staff", "admin"]);
    const order = state.orders.find((o) => o._id === id);
    if (!order) throw new ApiError(404, "NOT_FOUND", "Order not found.");
    return computeBillPreview(state, order);
  },

  async billOrder(id) {
    const state = loadState();
    const staff = requireRole(state, ["staff", "admin"]);
    const order = state.orders.find((o) => o._id === id);
    if (!order) throw new ApiError(404, "NOT_FOUND", "Order not found.");
    if (order.status !== "Approved") {
      throw new ApiError(409, "INVALID_STATE", `Only Approved orders can be billed (current: ${order.status}).`);
    }

    const preview = computeBillPreview(state, order);
    if (!preview.canBill) {
      throw new ApiError(409, "CANNOT_BILL", preview.blockers[0] || "Insufficient usable stock to bill this order.", preview.blockers);
    }

    const now = new Date().toISOString();
    // Apply FEFO allocations atomically in mock state
    for (let i = 0; i < order.items.length; i++) {
      const item = order.items[i];
      const itemPreview = preview.items[i];
      item.allocations = itemPreview.allocations;

      for (const alloc of itemPreview.allocations) {
        const batch = state.batches.find((b) => b._id === alloc.batchId);
        if (!batch || batch.quantity < alloc.quantity || isBatchExpired(batch.expiryDate)) {
          throw new ApiError(409, "CONFLICT", "Stock changed while billing. Please retry.");
        }
        const before = batch.quantity;
        batch.quantity -= alloc.quantity;
        state.stockMovements.unshift({
          _id: uid("mov"),
          medicineId: item.medicineId,
          batchId: batch._id,
          batchNumber: batch.batchNumber,
          change: -alloc.quantity,
          quantityBefore: before,
          quantityAfter: batch.quantity,
          reason: "BILLED_ORDER",
          note: `Billed order ${order.orderNumber}`,
          orderId: order._id,
          performedBy: staff._id,
          performedAt: now,
        });
      }
    }

    order.status = "Billed";
    order.billedBy = staff._id;
    order.billedAt = now;
    order.updatedAt = now;
    order.lowStockWarnings = preview.lowStockWarnings.map((w) => ({
      medicineId: w.medicineId,
      name: w.name,
      remainingQuantity: w.remainingQuantity,
      minStockLevel: w.minStockLevel,
    }));

    saveState(state);
    return enrichOrder(state, order);
  },
};
