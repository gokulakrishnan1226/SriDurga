import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { User } from "../models/User.js";
import { AppError, asyncHandler } from "../utils/errors.js";
import { authenticate, requireRole } from "../middleware/auth.js";

const router = Router();

const createStaffSchema = z.object({
  name: z.string().trim().min(1, "Staff name is required.").max(120),
  email: z.string().trim().email("A valid email is required.").toLowerCase(),
  phone: z.string().trim().max(30).optional().default(""),
  password: z.string().min(6, "Password must be at least 6 characters.").max(128),
});

router.use(authenticate, requireRole("admin"));

router.get(
  "/staff",
  asyncHandler(async (_req, res) => {
    const staff = await User.find({ role: "staff" }).sort({ createdAt: -1 });
    res.json(staff.map((u) => u.toSafeJSON()));
  }),
);

router.post(
  "/staff",
  asyncHandler(async (req, res) => {
    const parsed = createStaffSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, "VALIDATION_ERROR", parsed.error.issues[0].message, parsed.error.issues);
    }
    const { name, email, phone, password } = parsed.data;
    const existing = await User.findOne({ email });
    if (existing) {
      throw new AppError(409, "DUPLICATE_EMAIL", "An account with this email already exists.");
    }
    const passwordHash = await bcrypt.hash(password, 10);
    const staff = await User.create({
      name,
      email,
      phone,
      passwordHash,
      role: "staff",
      createdBy: req.user._id,
    });
    res.status(201).json(staff.toSafeJSON());
  }),
);

export default router;
