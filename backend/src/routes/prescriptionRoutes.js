
import { Router } from "express";
import multer from "multer";
import crypto from "crypto";
import path from "path";
import { Readable } from "node:stream";
import { put, get } from "@vercel/blob";
import { z } from "zod";

import { Prescription } from "../models/Prescription.js";
import { AppError, asyncHandler } from "../utils/errors.js";
import { authenticate, requireRole } from "../middleware/auth.js";
import {
  assertValidObjectId,
  formatPrescription,
} from "../services/dataHelpers.js";

const router = Router();

const ALLOWED_MIME = new Set([
  "image/jpeg",
  "image/png",
  "application/pdf",
]);

const EXT_BY_MIME = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "application/pdf": ".pdf",
};

// Use memory storage instead of local disk storage.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 4 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME.has(file.mimetype)) {
      return cb(
        new AppError(
          400,
          "INVALID_FILE_TYPE",
          "Only JPEG, PNG, or PDF prescriptions are allowed."
        )
      );
    }
    cb(null, true);
  },
});

const reviewSchema = z.object({
  status: z.enum(["Approved", "Rejected"]),
  rejectionReason: z.string().trim().max(300).optional().default(""),
});

// Upload prescription
router.post(
  "/",
  authenticate,
  requireRole("customer"),
  upload.single("file"),
  asyncHandler(async (req, res) => {
    if (!req.file) {
      throw new AppError(
        400,
        "VALIDATION_ERROR",
        "Prescription file is required."
      );
    }

    const ext = EXT_BY_MIME[req.file.mimetype];
    const pathname = `prescriptions/${req.user._id}/${crypto.randomUUID()}${ext}`;

    // Upload to private Vercel Blob storage.
    const blob = await put(pathname, req.file.buffer, {
      access: "private",
      contentType: req.file.mimetype,
    });

    const rx = await Prescription.create({
      customerId: req.user._id,
      orderId: null,
      originalFilename: path.basename(req.file.originalname),
      storedFilename: blob.pathname,
      mimeType: req.file.mimetype,
      sizeBytes: req.file.size,
      status: "Pending",
      reviewedBy: null,
      reviewedAt: null,
      rejectionReason: "",
    });

    res.status(201).json(formatPrescription(rx));
  })
);

// Get customer's prescriptions
router.get(
  "/my",
  authenticate,
  requireRole("customer"),
  asyncHandler(async (req, res) => {
    const mine = await Prescription.find({
      customerId: req.user._id,
    }).sort({ createdAt: -1 });

    res.json(mine.map(formatPrescription));
  })
);

// Get prescription details
router.get(
  "/:id",
  authenticate,
  asyncHandler(async (req, res) => {
    assertValidObjectId(req.params.id, "prescription ID");

    const rx = await Prescription.findById(req.params.id);

    if (!rx) {
      throw new AppError(404, "NOT_FOUND", "Prescription not found.");
    }

    if (
      req.user.role === "customer" &&
      String(rx.customerId) !== String(req.user._id)
    ) {
      throw new AppError(
        403,
        "FORBIDDEN",
        "You can only view your own prescriptions."
      );
    }

    res.json(formatPrescription(rx));
  })
);

// View/download prescription file
router.get(
  "/:id/file",
  authenticate,
  asyncHandler(async (req, res, next) => {
    assertValidObjectId(req.params.id, "prescription ID");

    const rx = await Prescription.findById(req.params.id);

    if (!rx) {
      throw new AppError(404, "NOT_FOUND", "Prescription not found.");
    }

    if (
      req.user.role === "customer" &&
      String(rx.customerId) !== String(req.user._id)
    ) {
      throw new AppError(
        403,
        "FORBIDDEN",
        "You can only view your own prescriptions."
      );
    }

    // Retrieve the private file using the server-side Blob SDK.
    const blob = await get(rx.storedFilename, {
      access: "private",
    });

    if (!blob || blob.statusCode !== 200) {
      throw new AppError(
        404,
        "FILE_NOT_FOUND",
        "Prescription file is unavailable."
      );
    }

    res.setHeader("Content-Type", rx.mimeType);
    res.setHeader(
      "Content-Disposition",
      `inline; filename="${path.basename(rx.originalFilename).replace(
        /[^a-zA-Z0-9._-]/g,
        "_"
      )}"`
    );
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "private, no-store");

    const fileStream = Readable.fromWeb(blob.stream);

    fileStream.on("error", next);
    fileStream.pipe(res);
  })
);

// Staff/admin prescription review
router.patch(
  "/:id/review",
  authenticate,
  requireRole("staff", "admin"),
  asyncHandler(async (req, res) => {
    assertValidObjectId(req.params.id, "prescription ID");

    const parsed = reviewSchema.safeParse(req.body);

    if (!parsed.success) {
      throw new AppError(
        400,
        "VALIDATION_ERROR",
        parsed.error.issues[0].message
      );
    }

    const updated = await Prescription.findOneAndUpdate(
      {
        _id: req.params.id,
        status: "Pending",
      },
      {
        $set: {
          status: parsed.data.status,
          reviewedBy: req.user._id,
          reviewedAt: new Date(),
          rejectionReason:
            parsed.data.status === "Rejected"
              ? parsed.data.rejectionReason
              : "",
        },
      },
      { returnDocument: "after" }
    );

    if (!updated) {
      const exists = await Prescription.findById(req.params.id).select(
        "status"
      );

      if (!exists) {
        throw new AppError(404, "NOT_FOUND", "Prescription not found.");
      }

      throw new AppError(
        409,
        "INVALID_STATE",
        `Prescription has already been ${exists.status.toLowerCase()}.`
      );
    }

    res.json(formatPrescription(updated));
  })
);

export default router;
