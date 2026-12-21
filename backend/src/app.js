import express from "express";
import cors from "cors";
import { connectDB } from "./config/db.js";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import { env } from "./config/env.js";
import { notFoundHandler, errorHandler } from "./middleware/errorHandler.js";
import authRoutes from "./routes/authRoutes.js";
import adminRoutes from "./routes/adminRoutes.js";
import medicineRoutes from "./routes/medicineRoutes.js";
import inventoryRoutes from "./routes/inventoryRoutes.js";
import prescriptionRoutes from "./routes/prescriptionRoutes.js";
import orderRoutes from "./routes/orderRoutes.js";
import mongoose from "mongoose";

export function createApp() {
  const app = express();

  app.use(helmet({ crossOriginResourcePolicy: { policy: "same-site" } }));
  app.use(
    cors({
      origin: env.CORS_ORIGIN.split(",").map((o) => o.trim()),
      credentials: true,
    }),
  );
  app.use(cookieParser());
  app.use(express.json({ limit: "1mb" }));

  app.use(async (req, res, next) => {
    try {
      await connectDB();
      console.log("MongoDB connected successfully");
      next();
    } catch (error) {
      console.error("MongoDB connection failed:", error);
      next(error);
    }
  });
  console.log("MONGOOSE CONNECTION:", {
    readyState: mongoose.connection.readyState,
    database: mongoose.connection.name
  });
  console.log("DATABASE CONNECTION:", {
    readyState: connectDB ? "connected" : "unknown"
  });
  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok", mode: "mongodb-mongoose-phase3" });
  });

  app.use("/api/auth", authRoutes);
  app.use("/api/admin", adminRoutes);
  app.use("/api/medicines", medicineRoutes);
  app.use("/api/inventory", inventoryRoutes);
  app.use("/api/prescriptions", prescriptionRoutes);
  app.use("/api/orders", orderRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

const app = createApp();

export default app;