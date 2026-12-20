import { Router } from "express";
import mongoose from "mongoose";
import { z } from "zod";
import { Medicine } from "../models/Medicine.js";
import { Batch } from "../models/Batch.js";
import { StockMovement } from "../models/StockMovement.js";
import { AppError, asyncHandler } from "../utils/errors.js";
import { authenticate, requireRole } from "../middleware/auth.js";
import { assertValidObjectId, computeStockMap, enrichMedicine } from "../services/dataHelpers.js";

const router = Router();

const initialBatchSchema = z.object({
  batchNumber: z.string().trim().min(1, "Initial batch number is required.").max(60),
  expiryDate: z
    .string()
    .trim()
    .refine((v) => !Number.isNaN(new Date(v).getTime()), "Valid expiry date is required."),
  quantity: z.coerce.number().int("Batch quantity must be a whole number.").min(0, "Batch quantity cannot be negative."),
});

const createMedicineSchema = z.object({
  name: z.string().trim().min(1, "Medicine name is required.").max(150),
  manufacturer: z.string().trim().min(1, "Manufacturer is required.").max(120),
  category: z.string().trim().min(1, "Category is required.").max(80),
  unit: z.string().trim().min(1, "Unit is required.").max(60),
  price: z.coerce.number().min(0, "Price must be a non-negative number."),
  minStockLevel: z.coerce
    .number()
    .int("Minimum stock level must be a whole number.")
    .min(0, "Minimum stock level cannot be negative.")
    .default(10),
  description: z.string().trim().max(500).optional().default(""),
  requiresPrescription: z.boolean().optional().default(false),
  initialBatch: initialBatchSchema.optional(),
});

const updateMedicineSchema = z.object({
  name: z.string().trim().min(1, "Medicine name is required.").max(150).optional(),
  manufacturer: z.string().trim().min(1, "Manufacturer is required.").max(120).optional(),
  category: z.string().trim().min(1, "Category is required.").max(80).optional(),
  unit: z.string().trim().min(1, "Unit is required.").max(60).optional(),
  price: z.coerce.number().min(0, "Price must be a non-negative number.").optional(),
  minStockLevel: z.coerce
    .number()
    .int("Minimum stock level must be a whole number.")
    .min(0, "Minimum stock level cannot be negative.")
    .optional(),
  description: z.string().trim().max(500).optional(),
  requiresPrescription: z.boolean().optional(),
});

// Public catalog endpoints
router.get(
  "/",
  asyncHandler(async (req, res) => {
    const q = String(req.query.search || "").trim().toLowerCase();
    const category = String(req.query.category || "").trim();

    const filter = { isDeleted: false };
    if (category && category !== "All") {
      filter.category = category;
    }

    const meds = await Medicine.find(filter).sort({ createdAt: 1 }).lean();
    const filtered = q
      ? meds.filter(
          (m) => m.name.toLowerCase().includes(q) || m.manufacturer.toLowerCase().includes(q),
        )
      : meds;

    const stockMap = await computeStockMap(filtered.map((m) => m._id));
    const results = await Promise.all(
      filtered.map((m) => enrichMedicine(m, stockMap.get(String(m._id)))),
    );
    res.json(results);
  }),
);

router.get(
  "/:id",
  asyncHandler(async (req, res) => {
    assertValidObjectId(req.params.id, "medicine ID");
    const med = await Medicine.findOne({ _id: req.params.id, isDeleted: false }).lean();
    if (!med) {
      throw new AppError(404, "NOT_FOUND", "Medicine not found.");
    }
    res.json(await enrichMedicine(med));
  }),
);

// Admin-only mutations (transactional when initialBatch is provided)
router.post(
  "/",
  authenticate,
  requireRole("admin"),
  asyncHandler(async (req, res) => {
    const parsed = createMedicineSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, "VALIDATION_ERROR", parsed.error.issues[0].message, parsed.error.issues);
    }
    const { initialBatch, ...medData } = parsed.data;

    let createdMed;
    if (initialBatch) {
      const session = await mongoose.startSession();
      try {
        await session.withTransaction(async () => {
          const [med] = await Medicine.create([{ ...medData, isDeleted: false }], { session });
          const cleanBatch = initialBatch.batchNumber.toUpperCase();
          const expiryUtc = new Date(`${initialBatch.expiryDate.slice(0, 10)}T00:00:00.000Z`);
          const [batch] = await Batch.create(
            [{ medicineId: med._id, batchNumber: cleanBatch, expiryDate: expiryUtc, quantity: initialBatch.quantity }],
            { session },
          );
          if (batch.quantity > 0) {
            await StockMovement.create(
              [
                {
                  medicineId: med._id,
                  batchId: batch._id,
                  batchNumber: batch.batchNumber,
                  change: batch.quantity,
                  quantityBefore: 0,
                  quantityAfter: batch.quantity,
                  reason: "INITIAL_STOCK",
                  note: "Initial stock on medicine creation",
                  orderId: null,
                  performedBy: req.user._id,
                  performedAt: new Date(),
                },
              ],
              { session },
            );
          }
          createdMed = med;
        });
      } finally {
        await session.endSession();
      }
    } else {
      createdMed = await Medicine.create({ ...medData, isDeleted: false });
    }

    res.status(201).json(await enrichMedicine(createdMed));
  }),
);

router.put(
  "/:id",
  authenticate,
  requireRole("admin"),
  asyncHandler(async (req, res) => {
    assertValidObjectId(req.params.id, "medicine ID");
    const parsed = updateMedicineSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, "VALIDATION_ERROR", parsed.error.issues[0].message, parsed.error.issues);
    }
    const med = await Medicine.findOneAndUpdate(
      { _id: req.params.id, isDeleted: false },
      { $set: parsed.data },
      { returnDocument: "after", runValidators: true },
    );
    if (!med) {
      throw new AppError(404, "NOT_FOUND", "Medicine not found.");
    }
    res.json(await enrichMedicine(med));
  }),
);

router.delete(
  "/:id",
  authenticate,
  requireRole("admin"),
  asyncHandler(async (req, res) => {
    assertValidObjectId(req.params.id, "medicine ID");
    const med = await Medicine.findOneAndUpdate(
      { _id: req.params.id, isDeleted: false },
      { $set: { isDeleted: true } },
      { returnDocument: "after" },
    );
    if (!med) {
      throw new AppError(404, "NOT_FOUND", "Medicine not found.");
    }
    res.json({ ok: true, id: String(med._id) });
  }),
);

export default router;
