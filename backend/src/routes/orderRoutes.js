import { Router } from "express";
import mongoose from "mongoose";
import { z } from "zod";
import { Medicine } from "../models/Medicine.js";
import { Batch } from "../models/Batch.js";
import { StockMovement } from "../models/StockMovement.js";
import { Prescription } from "../models/Prescription.js";
import { Order } from "../models/Order.js";
import { nextOrderNumber } from "../models/Counter.js";
import { AppError, asyncHandler } from "../utils/errors.js";
import { authenticate, requireRole } from "../middleware/auth.js";
import {
  assertValidObjectId,
  computeBillPreview,
  enrichOrder,
  enrichOrders,
  getExpiryQueryCondition,
} from "../services/dataHelpers.js";

const router = Router();

const placeOrderSchema = z.object({
  items: z
    .array(
      z.object({
        medicineId: z.string().min(1),
        quantity: z.coerce.number().int("Quantity must be a whole number.").min(1, "Quantity must be at least 1."),
      }),
    )
    .min(1, "Order must contain at least one item."),
  prescriptionId: z.string().nullable().optional().default(null),
});

const rejectOrderSchema = z.object({
  rejectionReason: z.string().trim().max(300).optional().default(""),
});

router.post(
  "/",
  authenticate,
  requireRole("customer"),
  asyncHandler(async (req, res) => {
    const parsed = placeOrderSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, "VALIDATION_ERROR", parsed.error.issues[0].message, parsed.error.issues);
    }

    // Merge duplicate medicineIds so combined quantity is evaluated cleanly
    const mergedQty = new Map();
    for (const item of parsed.data.items) {
      assertValidObjectId(item.medicineId, "medicine ID");
      mergedQty.set(item.medicineId, (mergedQty.get(item.medicineId) || 0) + item.quantity);
    }

    if (parsed.data.prescriptionId) {
      assertValidObjectId(parsed.data.prescriptionId, "prescription ID");
    }

    let createdOrder;
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        const meds = await Medicine.find({
          _id: { $in: [...mergedQty.keys()] },
          isDeleted: false,
        }).session(session);

        const medMap = new Map(meds.map((m) => [String(m._id), m]));
        const orderItems = [];
        let requiresPrescription = false;
        let totalAmount = 0;

        for (const [medicineId, quantity] of mergedQty.entries()) {
          const med = medMap.get(medicineId);
          if (!med) {
            throw new AppError(404, "NOT_FOUND", "One or more medicines are no longer available.");
          }
          if (med.requiresPrescription) requiresPrescription = true;
          const lineTotal = Number((med.price * quantity).toFixed(2));
          totalAmount = Number((totalAmount + lineTotal).toFixed(2));
          orderItems.push({
            medicineId: med._id,
            name: med.name,
            manufacturer: med.manufacturer,
            unit: med.unit,
            requiresPrescription: Boolean(med.requiresPrescription),
            unitPrice: med.price, // Server-derived, ignores client price
            quantity,
            lineTotal,
            allocations: [],
          });
        }

        let linkedRx = null;
        if (requiresPrescription) {
          if (!parsed.data.prescriptionId) {
            throw new AppError(
              400,
              "PRESCRIPTION_REQUIRED",
              "A prescription upload is required for prescription medicines.",
            );
          }
          linkedRx = await Prescription.findOne({
            _id: parsed.data.prescriptionId,
            customerId: req.user._id,
          }).session(session);
          if (!linkedRx) {
            throw new AppError(
              400,
              "INVALID_PRESCRIPTION",
              "Uploaded prescription not found for your account.",
            );
          }
        }

        const orderNumber = await nextOrderNumber(session);
        const [order] = await Order.create(
          [
            {
              orderNumber,
              customerId: req.user._id,
              items: orderItems,
              requiresPrescription,
              prescriptionId: linkedRx ? linkedRx._id : null,
              status: "Placed",
              totalAmount,
              rejectionReason: "",
              lowStockWarnings: [],
            },
          ],
          { session },
        );

        if (linkedRx) {
          linkedRx.orderId = order._id;
          await linkedRx.save({ session });
        }

        createdOrder = order;
      });
    } finally {
      await session.endSession();
    }

    // Stock does NOT reduce at order placement — only at billing!
    res.status(201).json(await enrichOrder(createdOrder));
  }),
);

router.get(
  "/my",
  authenticate,
  requireRole("customer"),
  asyncHandler(async (req, res) => {
    const orders = await Order.find({ customerId: req.user._id }).sort({ createdAt: -1 }).lean();
    res.json(await enrichOrders(orders));
  }),
);

router.get(
  "/",
  authenticate,
  requireRole("staff", "admin"),
  asyncHandler(async (req, res) => {
    const status = String(req.query.status || "").trim();
    const filter = status && status !== "All" ? { status } : {};
    const orders = await Order.find(filter).sort({ createdAt: -1 }).lean();
    res.json(await enrichOrders(orders));
  }),
);

router.get(
  "/:id",
  authenticate,
  asyncHandler(async (req, res) => {
    assertValidObjectId(req.params.id, "order ID");
    const order = await Order.findById(req.params.id).lean();
    if (!order) throw new AppError(404, "NOT_FOUND", "Order not found.");
    if (req.user.role === "customer" && String(order.customerId) !== String(req.user._id)) {
      throw new AppError(403, "FORBIDDEN", "You can only view your own orders.");
    }
    res.json(await enrichOrder(order));
  }),
);

router.patch(
  "/:id/approve",
  authenticate,
  requireRole("staff", "admin"),
  asyncHandler(async (req, res) => {
    assertValidObjectId(req.params.id, "order ID");
    const order = await Order.findById(req.params.id);
    if (!order) throw new AppError(404, "NOT_FOUND", "Order not found.");
    if (order.status !== "Placed") {
      throw new AppError(409, "INVALID_STATE", `Only Placed orders can be approved (current: ${order.status}).`);
    }
    if (order.requiresPrescription) {
      const rx = await Prescription.findById(order.prescriptionId).select("status");
      if (!rx || rx.status !== "Approved") {
        throw new AppError(
          409,
          "PRESCRIPTION_NOT_APPROVED",
          "Approve the uploaded prescription before approving this order.",
        );
      }
    }

    const updated = await Order.findOneAndUpdate(
      { _id: order._id, status: "Placed" },
      { $set: { status: "Approved", approvedBy: req.user._id, approvedAt: new Date() } },
      { returnDocument: "after" },
    );
    if (!updated) {
      throw new AppError(409, "INVALID_STATE", "Order status changed while approving. Please retry.");
    }
    res.json(await enrichOrder(updated));
  }),
);

router.patch(
  "/:id/reject",
  authenticate,
  requireRole("staff", "admin"),
  asyncHandler(async (req, res) => {
    assertValidObjectId(req.params.id, "order ID");
    const parsed = rejectOrderSchema.safeParse(req.body || {});
    if (!parsed.success) {
      throw new AppError(400, "VALIDATION_ERROR", parsed.error.issues[0].message);
    }

    const updated = await Order.findOneAndUpdate(
      { _id: req.params.id, status: "Placed" },
      {
        $set: {
          status: "Rejected",
          rejectedBy: req.user._id,
          rejectedAt: new Date(),
          rejectionReason: parsed.data.rejectionReason,
        },
      },
      { returnDocument: "after" },
    );
    if (!updated) {
      const exists = await Order.findById(req.params.id).select("status");
      if (!exists) throw new AppError(404, "NOT_FOUND", "Order not found.");
      throw new AppError(409, "INVALID_STATE", `Only Placed orders can be rejected (current: ${exists.status}).`);
    }
    res.json(await enrichOrder(updated));
  }),
);

router.get(
  "/:id/bill-preview",
  authenticate,
  requireRole("staff", "admin"),
  asyncHandler(async (req, res) => {
    assertValidObjectId(req.params.id, "order ID");
    const order = await Order.findById(req.params.id).lean();
    if (!order) throw new AppError(404, "NOT_FOUND", "Order not found.");
    res.json(await computeBillPreview(order));
  }),
);

/**
 * Transactional FEFO billing:
 * - Atomically claims Approved -> Billed exactly once per order.
 * - Re-verifies approved prescription if required.
 * - Sorts items by medicineId to minimize lock-order contention.
 * - Allocates earliest-expiring non-expired batches conditionally (quantity >= take & expiryDate valid).
 * - Aborts cleanly on insufficient stock or concurrent conflict (zero partial deductions, never negative).
 */
router.post(
  "/:id/bill",
  authenticate,
  requireRole("staff", "admin"),
  asyncHandler(async (req, res) => {
    assertValidObjectId(req.params.id, "order ID");

    let billedOrder;
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        const order = await Order.findOneAndUpdate(
          { _id: req.params.id, status: "Approved" },
          { $set: { status: "Billed", billedBy: req.user._id, billedAt: new Date() } },
          { returnDocument: "after", session },
        );

        if (!order) {
          const exists = await Order.findById(req.params.id).select("status").session(session);
          if (!exists) throw new AppError(404, "NOT_FOUND", "Order not found.");
          throw new AppError(
            409,
            "INVALID_STATE",
            `Only Approved orders can be billed (current: ${exists.status}).`,
          );
        }

        if (order.requiresPrescription) {
          const rx = await Prescription.findById(order.prescriptionId).session(session);
          if (!rx || rx.status !== "Approved") {
            throw new AppError(409, "PRESCRIPTION_NOT_APPROVED", "Prescription must be approved before billing.");
          }
        }

        const expiryCond = getExpiryQueryCondition();
        const sortedIndices = order.items
          .map((_, idx) => idx)
          .sort((a, b) => String(order.items[a].medicineId).localeCompare(String(order.items[b].medicineId)));

        const lowStockWarnings = [];
        const movementsToCreate = [];
        const now = new Date();

        for (const idx of sortedIndices) {
          const item = order.items[idx];
          const med = await Medicine.findById(item.medicineId).select("minStockLevel name").session(session);
          const minStockLevel = med ? med.minStockLevel : 10;

          const validBatches = await Batch.find({
            medicineId: item.medicineId,
            quantity: { $gt: 0 },
            expiryDate: expiryCond,
          })
            .sort({ expiryDate: 1, _id: 1 })
            .session(session);

          const availableBefore = validBatches.reduce((sum, b) => sum + b.quantity, 0);
          if (availableBefore < item.quantity) {
            throw new AppError(
              409,
              "INSUFFICIENT_STOCK",
              `Insufficient usable (non-expired) stock for ${item.name}: need ${item.quantity}, available ${availableBefore}.`,
            );
          }

          let remaining = item.quantity;
          const allocations = [];

          for (const batch of validBatches) {
            if (remaining <= 0) break;
            const take = Math.min(batch.quantity, remaining);

            // Conditional atomic decrement: guarantees stock never goes below zero or sells expired batch
            const decremented = await Batch.findOneAndUpdate(
              { _id: batch._id, quantity: { $gte: take }, expiryDate: expiryCond },
              { $inc: { quantity: -take } },
              { returnDocument: "after", session },
            );

            if (!decremented) {
              throw new AppError(409, "WRITE_CONFLICT", "Stock changed while billing. Please retry.");
            }

            allocations.push({
              batchId: batch._id,
              batchNumber: batch.batchNumber,
              expiryDate: batch.expiryDate,
              quantity: take,
            });

            movementsToCreate.push({
              medicineId: item.medicineId,
              batchId: batch._id,
              batchNumber: batch.batchNumber,
              change: -take,
              quantityBefore: decremented.quantity + take,
              quantityAfter: decremented.quantity,
              reason: "BILLED_ORDER",
              note: `Billed order ${order.orderNumber}`,
              orderId: order._id,
              performedBy: req.user._id,
              performedAt: now,
            });

            remaining -= take;
          }

          order.items[idx].allocations = allocations;

          const remainingAfterBill = availableBefore - item.quantity;
          if (availableBefore <= minStockLevel || remainingAfterBill <= minStockLevel) {
            lowStockWarnings.push({
              medicineId: item.medicineId,
              name: item.name,
              remainingQuantity: remainingAfterBill,
              minStockLevel,
            });
          }
        }

        if (movementsToCreate.length > 0) {
          await StockMovement.insertMany(movementsToCreate, { session });
        }

        order.lowStockWarnings = lowStockWarnings;
        await order.save({ session });
        billedOrder = order;
      });
    } finally {
      await session.endSession();
    }

    res.json(await enrichOrder(billedOrder));
  }),
);

export default router;
