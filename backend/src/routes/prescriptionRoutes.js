import { Router } from "express";
import multer from "multer";
import crypto from "crypto";
import path from "path";
import fs from "fs";
import { z } from "zod";
import { env } from "../config/env.js";
import { Prescription } from "../models/Prescription.js";
import { AppError, asyncHandler } from "../utils/errors.js";
import { authenticate, requireRole } from "../middleware/auth.js";
import { assertValidObjectId, formatPrescription } from "../services/dataHelpers.js";

const router = Router();

fs.mkdirSync(env.UPLOADS_DIR, { recursive: true });

const ALLOWED_MIME = new Set(["image/jpeg", "image/png", "application/pdf"]);
const EXT_BY_MIME = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "application/pdf": ".pdf",
};

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, env.UPLOADS_DIR),
  filename: (_req, file, cb) => {
    const ext = EXT_BY_MIME[file.mimetype] || ".bin";
    cb(null, `${crypto.randomUUID()}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME.has(file.mimetype)) {
      return cb(new AppError(400, "INVALID_FILE_TYPE", "Only JPEG, PNG, or PDF prescriptions are allowed."));
    }
    return cb(null, true);
  },
});

const reviewSchema = z.object({
  status: z.enum(["Approved", "Rejected"]),
  rejectionReason: z.string().trim().max(300).optional().default(""),
});

router.post(
  "/",
  authenticate,
  requireRole("customer"),
  upload.single("file"),
  asyncHandler(async (req, res) => {
    if (!req.file) {
      throw new AppError(400, "VALIDATION_ERROR", "Prescription file is required.");
    }
    const rx = await Prescription.create({
      customerId: req.user._id,
      orderId: null,
      originalFilename: req.file.originalname,
      storedFilename: req.file.filename,
      mimeType: req.file.mimetype,
      sizeBytes: req.file.size,
      status: "Pending",
      reviewedBy: null,
      reviewedAt: null,
      rejectionReason: "",
    });
    res.status(201).json(formatPrescription(rx));
  }),
);

router.get(
  "/my",
  authenticate,
  requireRole("customer"),
  asyncHandler(async (req, res) => {
    const mine = await Prescription.find({ customerId: req.user._id }).sort({ createdAt: -1 });
    res.json(mine.map(formatPrescription));
  }),
);

router.get(
  "/:id",
  authenticate,
  asyncHandler(async (req, res) => {
    assertValidObjectId(req.params.id, "prescription ID");
    const rx = await Prescription.findById(req.params.id);
    if (!rx) throw new AppError(404, "NOT_FOUND", "Prescription not found.");
    if (req.user.role === "customer" && String(rx.customerId) !== String(req.user._id)) {
      throw new AppError(403, "FORBIDDEN", "You can only view your own prescriptions.");
    }
    res.json(formatPrescription(rx));
  }),
);

router.get(
  "/:id/file",
  authenticate,
  asyncHandler(async (req, res) => {
    assertValidObjectId(req.params.id, "prescription ID");
    const rx = await Prescription.findById(req.params.id);
    if (!rx) throw new AppError(404, "NOT_FOUND", "Prescription not found.");
    if (req.user.role === "customer" && String(rx.customerId) !== String(req.user._id)) {
      throw new AppError(403, "FORBIDDEN", "You can only view your own prescriptions.");
    }
    const fullPath = path.join(env.UPLOADS_DIR, path.basename(rx.storedFilename));
    if (!fs.existsSync(fullPath)) {
      throw new AppError(404, "FILE_NOT_FOUND", "Prescription file is unavailable.");
    }
    res.setHeader("Content-Type", rx.mimeType);
    res.setHeader(
      "Content-Disposition",
      `inline; filename="${rx.originalFilename.replace(/[^a-zA-Z0-9._-]/g, "_")}"`,
    );
    fs.createReadStream(fullPath).pipe(res);
  }),
);

router.patch(
  "/:id/review",
  authenticate,
  requireRole("staff", "admin"),
  asyncHandler(async (req, res) => {
    assertValidObjectId(req.params.id, "prescription ID");
    const parsed = reviewSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, "VALIDATION_ERROR", parsed.error.issues[0].message);
    }

    const updated = await Prescription.findOneAndUpdate(
      { _id: req.params.id, status: "Pending" },
      {
        $set: {
          status: parsed.data.status,
          reviewedBy: req.user._id,
          reviewedAt: new Date(),
          rejectionReason: parsed.data.status === "Rejected" ? parsed.data.rejectionReason : "",
        },
      },
      { returnDocument: "after" },
    );

    if (!updated) {
      const exists = await Prescription.findById(req.params.id).select("status");
      if (!exists) throw new AppError(404, "NOT_FOUND", "Prescription not found.");
      throw new AppError(409, "INVALID_STATE", `Prescription has already been ${exists.status.toLowerCase()}.`);
    }

    // 2-step rule: reviewing prescription does NOT auto-approve/reject the order
    res.json(formatPrescription(updated));
  }),
);

export default router;
