import mongoose from "mongoose";
import { Batch } from "../models/Batch.js";
import { Medicine } from "../models/Medicine.js";
import { Prescription } from "../models/Prescription.js";
import { User } from "../models/User.js";
import { isBatchExpired } from "../utils/expiry.js";
import { AppError } from "../utils/errors.js";

export function assertValidObjectId(id, label = "ID") {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new AppError(400, "INVALID_ID", `Invalid ${label}.`);
  }
}

export function formatDateOnly(dateVal) {
  if (!dateVal) return null;
  const d = new Date(dateVal);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
}

/**
 * Returns the UTC cutoff Date for MongoDB queries so that expired batches are excluded atomically.
 * - strict (default, inclusiveToday=false): batch expiryDate must be > endOfYesterday?
 *   Wait: we store expiryDate as UTC midnight YYYY-MM-DDT00:00:00.000Z.
 *   So if today is 2026-12-20:
 *     - strict (expiring today IS expired): expiryDate > 2026-12-20T00:00:00.000Z
 *     - inclusiveToday (usable through today): expiryDate >= 2026-12-20T00:00:00.000Z
 */
export function getExpiryQueryCondition(referenceDate = new Date(), inclusiveToday = undefined) {
  const todayUtcMidnight = new Date(`${new Date(referenceDate).toISOString().slice(0, 10)}T00:00:00.000Z`);
  const useInclusive =
    inclusiveToday !== undefined ? inclusiveToday : process.env.EXPIRY_INCLUSIVE_TODAY === "true";
  return useInclusive ? { $gte: todayUtcMidnight } : { $gt: todayUtcMidnight };
}

export function serializeBatch(b) {
  const expiryDate = formatDateOnly(b.expiryDate);
  return {
    _id: String(b._id),
    medicineId: String(b.medicineId),
    batchNumber: b.batchNumber,
    expiryDate,
    quantity: b.quantity,
    isExpired: isBatchExpired(expiryDate),
    createdAt: b.createdAt,
    updatedAt: b.updatedAt,
  };
}

export async function computeStockMap(medicineIds, session = null) {
  const query = Batch.find({ medicineId: { $in: medicineIds } }).sort({ expiryDate: 1, _id: 1 });
  if (session) query.session(session);
  const batches = await query.lean();

  const map = new Map();
  for (const id of medicineIds) {
    map.set(String(id), { batches: [], usableStock: 0, expiredStock: 0 });
  }

  for (const b of batches) {
    const key = String(b.medicineId);
    const entry = map.get(key) || { batches: [], usableStock: 0, expiredStock: 0 };
    const serialized = serializeBatch(b);
    entry.batches.push(serialized);
    if (serialized.isExpired) entry.expiredStock += serialized.quantity;
    else entry.usableStock += serialized.quantity;
    map.set(key, entry);
  }
  return map;
}

export async function enrichMedicine(medDoc, stockInfo = null) {
  const med = typeof medDoc.toObject === "function" ? medDoc.toObject() : medDoc;
  const info = stockInfo || (await computeStockMap([med._id])).get(String(med._id));
  return {
    _id: String(med._id),
    name: med.name,
    manufacturer: med.manufacturer,
    category: med.category,
    unit: med.unit,
    description: med.description || "",
    price: med.price,
    requiresPrescription: Boolean(med.requiresPrescription),
    minStockLevel: med.minStockLevel,
    isDeleted: Boolean(med.isDeleted),
    usableStock: info.usableStock,
    expiredStock: info.expiredStock,
    isLowStock: info.usableStock <= med.minStockLevel,
    createdAt: med.createdAt,
    updatedAt: med.updatedAt,
  };
}

export function formatPrescription(rxDoc) {
  const rx = typeof rxDoc.toObject === "function" ? rxDoc.toObject() : rxDoc;
  return {
    _id: String(rx._id),
    customerId: String(rx.customerId),
    orderId: rx.orderId ? String(rx.orderId) : null,
    originalFilename: rx.originalFilename,
    mimeType: rx.mimeType,
    sizeBytes: rx.sizeBytes,
    status: rx.status,
    reviewedBy: rx.reviewedBy ? String(rx.reviewedBy) : null,
    reviewedAt: rx.reviewedAt,
    rejectionReason: rx.rejectionReason || "",
    fileUrl: `/api/prescriptions/${rx._id}/file`,
    createdAt: rx.createdAt,
  };
}

export async function enrichOrders(orderDocs, session = null) {
  if (!orderDocs.length) return [];

  const userIds = new Set();
  const rxIds = new Set();

  for (const doc of orderDocs) {
    if (doc.customerId) userIds.add(String(doc.customerId));
    if (doc.approvedBy) userIds.add(String(doc.approvedBy));
    if (doc.rejectedBy) userIds.add(String(doc.rejectedBy));
    if (doc.billedBy) userIds.add(String(doc.billedBy));
    if (doc.prescriptionId) rxIds.add(String(doc.prescriptionId));
  }

  const userQ = User.find({ _id: { $in: [...userIds] } }).select("name email phone role");
  if (session) userQ.session(session);
  const rxQ = Prescription.find({ _id: { $in: [...rxIds] } });
  if (session) rxQ.session(session);

  const [users, prescriptions] = await Promise.all([userQ.lean(), rxQ.lean()]);
  const userMap = new Map(users.map((u) => [String(u._id), u]));
  const rxMap = new Map(prescriptions.map((r) => [String(r._id), r]));

  return orderDocs.map((raw) => {
    const o = typeof raw.toObject === "function" ? raw.toObject() : raw;
    const customer = userMap.get(String(o.customerId));
    const rx = o.prescriptionId ? rxMap.get(String(o.prescriptionId)) : null;
    const approvedByUser = o.approvedBy ? userMap.get(String(o.approvedBy)) : null;
    const rejectedByUser = o.rejectedBy ? userMap.get(String(o.rejectedBy)) : null;
    const billedByUser = o.billedBy ? userMap.get(String(o.billedBy)) : null;

    return {
      _id: String(o._id),
      orderNumber: o.orderNumber,
      customerId: String(o.customerId),
      items: (o.items || []).map((it) => ({
        medicineId: String(it.medicineId),
        name: it.name,
        manufacturer: it.manufacturer,
        unit: it.unit,
        requiresPrescription: Boolean(it.requiresPrescription),
        unitPrice: it.unitPrice,
        quantity: it.quantity,
        lineTotal: it.lineTotal,
        allocations: (it.allocations || []).map((a) => ({
          batchId: String(a.batchId),
          batchNumber: a.batchNumber,
          expiryDate: formatDateOnly(a.expiryDate),
          quantity: a.quantity,
        })),
      })),
      requiresPrescription: Boolean(o.requiresPrescription),
      prescriptionId: o.prescriptionId ? String(o.prescriptionId) : null,
      status: o.status,
      totalAmount: o.totalAmount,
      rejectionReason: o.rejectionReason || "",
      approvedBy: o.approvedBy ? String(o.approvedBy) : null,
      approvedAt: o.approvedAt,
      rejectedBy: o.rejectedBy ? String(o.rejectedBy) : null,
      rejectedAt: o.rejectedAt,
      billedBy: o.billedBy ? String(o.billedBy) : null,
      billedAt: o.billedAt,
      lowStockWarnings: (o.lowStockWarnings || []).map((w) => ({
        medicineId: String(w.medicineId),
        name: w.name,
        remainingQuantity: w.remainingQuantity,
        minStockLevel: w.minStockLevel,
      })),
      createdAt: o.createdAt,
      updatedAt: o.updatedAt,
      customer: customer
        ? { _id: String(customer._id), name: customer.name, email: customer.email, phone: customer.phone || "" }
        : null,
      prescription: rx ? formatPrescription(rx) : null,
      approvedByUser: approvedByUser ? { _id: String(approvedByUser._id), name: approvedByUser.name } : null,
      rejectedByUser: rejectedByUser ? { _id: String(rejectedByUser._id), name: rejectedByUser.name } : null,
      billedByUser: billedByUser ? { _id: String(billedByUser._id), name: billedByUser.name } : null,
    };
  });
}

export async function enrichOrder(orderDoc, session = null) {
  const [enriched] = await enrichOrders([orderDoc], session);
  return enriched;
}

export async function computeBillPreview(orderDoc, session = null) {
  const itemPreviews = [];
  const lowStockWarnings = [];
  let canBill = orderDoc.status === "Approved";
  const blockers = [];

  if (orderDoc.status !== "Approved") {
    blockers.push(`Order must be Approved before billing (current status: ${orderDoc.status}).`);
  }

  if (orderDoc.requiresPrescription) {
    const rxQ = Prescription.findById(orderDoc.prescriptionId);
    if (session) rxQ.session(session);
    const rx = await rxQ.lean();
    if (!rx || rx.status !== "Approved") {
      canBill = false;
      blockers.push("Prescription must be approved before billing.");
    }
  }

  const medicineIds = orderDoc.items.map((it) => it.medicineId);
  const medQ = Medicine.find({ _id: { $in: medicineIds } }).select("minStockLevel name");
  if (session) medQ.session(session);
  const batchQ = Batch.find({
    medicineId: { $in: medicineIds },
    quantity: { $gt: 0 },
    expiryDate: getExpiryQueryCondition(),
  }).sort({ expiryDate: 1, _id: 1 });
  if (session) batchQ.session(session);

  const [meds, validBatchesAll] = await Promise.all([medQ.lean(), batchQ.lean()]);
  const medMap = new Map(meds.map((m) => [String(m._id), m]));

  for (const item of orderDoc.items) {
    const medIdStr = String(item.medicineId);
    const med = medMap.get(medIdStr);
    const minStockLevel = med ? med.minStockLevel : 10;

    const validBatches = validBatchesAll.filter((b) => String(b.medicineId) === medIdStr);
    const available = validBatches.reduce((sum, b) => sum + b.quantity, 0);

    let remaining = item.quantity;
    const allocations = [];
    for (const b of validBatches) {
      if (remaining <= 0) break;
      const take = Math.min(b.quantity, remaining);
      allocations.push({
        batchId: String(b._id),
        batchNumber: b.batchNumber,
        expiryDate: formatDateOnly(b.expiryDate),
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
        medicineId: medIdStr,
        name: item.name,
        availableBefore: available,
        remainingQuantity: remainingAfterBill,
        minStockLevel,
      });
    }

    itemPreviews.push({
      medicineId: medIdStr,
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
    orderId: String(orderDoc._id),
    orderNumber: orderDoc.orderNumber,
    canBill,
    blockers,
    items: itemPreviews,
    lowStockWarnings,
  };
}
