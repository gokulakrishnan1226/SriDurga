import { Router } from "express";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { User } from "../models/User.js";
import { AppError, asyncHandler } from "../utils/errors.js";
import { authenticate, signAuthToken, setAuthCookie, clearAuthCookie } from "../middleware/auth.js";

const router = Router();

const registerSchema = z.object({
  name: z.string().trim().min(1, "Full name is required.").max(120),
  email: z.string().trim().email("A valid email is required.").toLowerCase(),
  phone: z.string().trim().max(30).optional().default(""),
  password: z.string().min(6, "Password must be at least 6 characters.").max(128),
});

const loginSchema = z.object({
  email: z.string().trim().email("A valid email is required.").toLowerCase(),
  password: z.string().min(1, "Password is required."),
});

router.post(
  "/register",
  asyncHandler(async (req, res) => {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, "VALIDATION_ERROR", parsed.error.issues[0].message, parsed.error.issues);
    }
    const { name, email, phone, password } = parsed.data;

    console.log("DATABASE DIAGNOSTICS:", {
      mongooseReadyState: mongoose.connection.readyState,
      userReadyState: User.db.readyState,
      sameConnection: User.db === mongoose.connection,
      databaseName: User.db.name,
      modelName: User.modelName
    });

    const existing = await User.findOne({ email });
    if (existing) {
      throw new AppError(409, "DUPLICATE_EMAIL", "An account with this email already exists.");
    }
    const passwordHash = await bcrypt.hash(password, 10);
    // Role is ALWAYS forced to 'customer' on public registration

    const user = await User.create({ name, email, phone, passwordHash, role: "customer", createdBy: null });
    const token = signAuthToken(user);
    setAuthCookie(res, token);
    res.status(201).json({ user: user.toSafeJSON() });
  }),
);

router.post(
  "/login",
  asyncHandler(async (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, "VALIDATION_ERROR", parsed.error.issues[0].message);
    }
    const { email, password } = parsed.data;

    console.log("Login DB diagnostics:", {
      mongooseState: User.db.readyState,
      database: User.db.name,
      model: User.modelName
    });

    const user = await User.findOne({ email }).select("+passwordHash");
    if (!user) {
      throw new AppError(401, "INVALID_CREDENTIALS", "Invalid email or password.");
    }
    const match = await bcrypt.compare(password, user.passwordHash);
    if (!match) {
      throw new AppError(401, "INVALID_CREDENTIALS", "Invalid email or password.");
    }
    const token = signAuthToken(user);
    setAuthCookie(res, token);
    res.json({ user: user.toSafeJSON() });
  }),
);

router.post("/logout", (_req, res) => {
  clearAuthCookie(res);
  res.json({ ok: true });
});

router.get("/me", authenticate, (req, res) => {
  res.json({ user: req.user.toSafeJSON() });
});

export default router;
