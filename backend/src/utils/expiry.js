import { env } from "../config/env.js";

function toUtcDateKey(value) {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return d.toISOString().slice(0, 10);
}

/**
 * Centralized expiry cutoff rule.
 * Controlled via EXPIRY_INCLUSIVE_TODAY env var (default false: batch expiring today is expired).
 */
export function isBatchExpired(expiryDate, referenceDate = new Date(), inclusiveToday = env.EXPIRY_INCLUSIVE_TODAY) {
  const expiryKey = toUtcDateKey(expiryDate);
  const todayKey = toUtcDateKey(referenceDate);
  if (!expiryKey) return true;
  return inclusiveToday ? expiryKey < todayKey : expiryKey <= todayKey;
}
