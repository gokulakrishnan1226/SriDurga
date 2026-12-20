import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../../.env") });

const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET || JWT_SECRET.length < 16) {
  throw new Error("JWT_SECRET environment variable must be set (minimum 16 characters).");
}

export const env = {
  NODE_ENV: process.env.NODE_ENV || "development",
  PORT: Number(process.env.PORT || 5000),
  CORS_ORIGIN: process.env.CORS_ORIGIN || "http://localhost:8080",
  JWT_SECRET,
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || "7d",
  SEED_ADMIN_NAME: process.env.SEED_ADMIN_NAME || "Store Admin",
  SEED_ADMIN_EMAIL: (process.env.SEED_ADMIN_EMAIL || "").trim().toLowerCase(),
  SEED_ADMIN_PASSWORD: process.env.SEED_ADMIN_PASSWORD || "",
  EXPIRY_INCLUSIVE_TODAY: process.env.EXPIRY_INCLUSIVE_TODAY === "true",
  MONGO_URI: (process.env.MONGO_URI || "").trim(),
  MONGO_DB_NAME: (process.env.MONGO_DB_NAME || "sri_durga_pharmacy").trim(),
  UPLOADS_DIR: path.resolve(__dirname, "../../uploads/prescriptions"),
};
