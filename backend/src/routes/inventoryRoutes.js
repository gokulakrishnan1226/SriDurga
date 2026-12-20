import { Router } from "express";
import mongoose from "mongoose";
import { z } from "zod";
import { Medicine } from "../models/Medicine.js";
import { Batch } from "../models/Batch.js";
import { StockMovement } from "../models/StockMovement.js";
import { AppError, asyncHandler } from "../utils/errors.js";
import { authenticate, requireRole } from "../middleware/auth.js";
import { assertValidObjectId, computeStockMap, serializeBatch } from "../services/dataHelpers.js";

const router = Router();

const addBatchSchema = z.object({
  batchNumber: z.string().trim().min(1, "Batch number is required.").max(60),
  expiryDate: z
    .string()
    .trim()
    .refine((v) => !Number.isNaN(new Date(v).getTime()), "Valid expiry date is required."),
  quantity: z.coerce.number().int("Quantity must be a whole number.").min(0, "Quantity cannot be negative."),
  note: z.string().trim().max(300).optional().default(""),
});

const correctBatchSchema = z.object({
  batchNumber: z.string().trim().min(1, "Batch number is required.").max(60).optional(),
  expiryDate: z
    .string()
    .trim()
    .refine((v) => !Number.isNaN(new Date(v).getTime()), "Valid expiry date is required.")
    .optional(),
  quantity: z.coerce.number().int("Quantity must be a whole number.").min(0, "Quantity cannot be negative.").optional(),
  note: z.string().trim().min(1, "A reason / note is required for manual stock corrections.").max(300),
});

router.use(authenticate, requireRole("admin", "staff"));

router.get(
  "/",
  asyncHandler(async (_req, res) => {
    const meds = await Medicine.find({ isDeleted: false }).sort({ createdAt: 1 }).lean();
    const stockMap = await computeStockMap(meds.map((m) => m._id));
    const result = meds.map((m) => {
      const info = stockMap.get(String(m._id)) || { batches: [], usableStock: 0, expiredStock: 0 };
      return {
        _id: String(m._id),
        name: m.name,
        manufacturer: m.manufacturer,
        category: m.category,
        unit: m.unit,
        price: m.price,
        requiresPrescription: Boolean(m.requiresPrescription),
        minStockLevel: m.minStockLevel,
        usableStock: info.usableStock,
        expiredStock: info.expiredStock,
        isLowStock: info.usableStock <= m.minStockLevel,
        batches: info.batches,
      };
    });
    res.json(result);
  }),
);

router.get(
  "/low-stock",
  asyncHandler(async (_req, res) => {
    const meds = await Medicine.find({ isDeleted: false }).sort({ createdAt: 1 }).lean();
    const stockMap = await computeStockMap(meds.map((m) => m._id));
    const result = meds
      .map((m) => {
        const info = stockMap.get(String(m._id)) || { batches: [], usableStock: 0, expiredStock: 0 };
        return {
          _id: String(m._id),
          name: m.name,
          manufacturer: m.manufacturer,
          category: m.category,
          unit: m.unit,
          price: m.price,
          requiresPrescription: Boolean(m.requiresPrescription),
          minStockLevel: m.minStockLevel,
          usableStock: info.usableStock,
          expiredStock: info.expiredStock,
          isLowStock: info.usableStock <= m.minStockLevel,
          batches: info.batches,
        };
      })
      .filter((m) => m.isLowStock);
    res.json(result);
  }),
);

router.get(
  "/movements",
  asyncHandler(async (req, res) => {
    const medicineId = String(req.query.medicineId || "").trim();
    const reason = String(req.query.reason || "").trim();

    const filter = {};
    if (medicineId) {
      assertValidObjectId(medicineId, "medicine ID");
      filter.medicineId = medicineId;
    }
    if (reason) {
      filter.reason = reason;
    }

    const movements = await StockMovement.find(filter)
      .sort({ performedAt: -1, _id: -1 })
      .populate("medicineId", "name")
      .populate("performedBy", "name role")
      .populate("orderId", "orderNumber")
      .lean();

    res.json(
      movements.map((mv) => ({
        _id: String(mv._id),
        medicineId: mv.medicineId ? String(mv.medicineId._id) : null,
        medicineName: mv.medicineId?.name || "Deleted Medicine",
        batchId: String(mv.batchId),
        batchNumber: mv.batchNumber,
        change: mv.change,
        quantityBefore: mv.quantityBefore,
        quantityAfter: mv.quantityAfter,
        reason: mv.reason,
        note: mv.note || "",
        orderId: mv.orderId ? String(mv.orderId._id) : null,
        orderNumber: mv.orderId?.orderNumber || null,
        performedBy: mv.performedBy ? String(mv.performedBy._id) : null,
        performedByName: mv.performedBy?.name || "System",
        performedByRole: mv.performedBy?.role || "",
        performedAt: mv.performedAt,
      })),
    );
  }),
);

// Admin-only batch creation (transactional)
router.post(
  "/medicines/:medicineId/batches",
  requireRole("admin"),
  asyncHandler(async (req, res) => {
    assertValidObjectId(req.params.medicineId, "medicine ID");
    const parsed = addBatchSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, "VALIDATION_ERROR", parsed.error.issues[0].message, parsed.error.issues);
    }

    let createdBatch;
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        const med = await Medicine.findOne({ _id: req.params.medicineId, isDeleted: false }).session(session);
        if (!med) {
          throw new AppError(404, "NOT_FOUND", "Medicine not found.");
        }
        const cleanBatch = parsed.data.batchNumber.toUpperCase();
        const expiryUtc = new Date(`${parsed.data.expiryDate.slice(0, 10)}T00:00:00.000Z`);

        const [batch] = await Batch.create(
          [{ medicineId: med._id, batchNumber: cleanBatch, expiryDate: expiryUtc, quantity: parsed.data.quantity }],
          { session },
        );
        if (batch.quantity > 0) {
          await StockMovement.create(
            [
              {
                medicineId: med._id,
                batchId: batch._id,
                batchNumber: cleanBatch,
                change: batch.quantity,
                quantityBefore: 0,
                quantityAfter: batch.quantity,
                reason: "BATCH_ADDED",
                note: parsed.data.note || "New batch received",
                orderId: null,
                performedBy: req.user._id,
                performedAt: new Date(),
              },
            ],
            { session },
          );
        }
        createdBatch = batch;
      });
    } finally {
      await session.endSession();
    }

    res.status(201).json(serializeBatch(createdBatch));
  }),
);

// Admin-only manual stock correction (transactional)
router.patch(
  "/batches/:batchId",
  requireRole("admin"),
  asyncHandler(async (req, res) => {
    assertValidObjectId(req.params.batchId, "batch ID");
    const parsed = correctBatchSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, "VALIDATION_ERROR", parsed.error.issues[0].message, parsed.error.issues);
    }

    let updatedBatch;
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        const batch = await Batch.findById(req.params.batchId).session(session);
        if (!batch) {
          throw new AppError(404, "NOT_FOUND", "Batch not found.");
        }

        const quantityBefore = batch.quantity;
        const quantityAfter = parsed.data.quantity !== undefined ? parsed.data.quantity : batch.quantity;

        if (parsed.data.batchNumber) {
          batch.batchNumber = parsed.data.batchNumber.toUpperCase();
        }
        if (parsed.data.expiryDate) {
          batch.expiryDate = new Date(`${parsed.data.expiryDate.slice(0, 10)}T00:00:00.000Z`);
        }
        batch.quantity = quantityAfter;
        await batch.save({ session });

        await StockMovement.create(
          [
            {
              medicineId: batch.medicineId,
              batchId: batch._id,
              batchNumber: batch.batchNumber,
              change: quantityAfter - quantityBefore,
              quantityBefore,
              quantityAfter,
              reason: "MANUAL_CORRECTION",
              note: parsed.data.note,
              orderId: null,
              performedBy: req.user._id,
              performedAt: new Date(),
            },
          ],
          { session },
        );

        updatedBatch = batch;
      });
    } finally {
      await session.endSession();
    }

    res.json(serializeBatch(updatedBatch));
  }),
);

export default router;
