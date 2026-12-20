/**
 * Centralized expiry cutoff rule.
 * Controlled via VITE_EXPIRY_INCLUSIVE_TODAY (default: false -> batch expiring today is considered expired).
 * Kept in one place so the policy can be switched later without changing business logic elsewhere.
 */
export const EXPIRY_INCLUSIVE_TODAY =
  import.meta.env.VITE_EXPIRY_INCLUSIVE_TODAY === "true";

function toUtcDateKey(value) {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return d.toISOString().slice(0, 10);
}

export function isBatchExpired(expiryDate, referenceDate = new Date(), inclusiveToday = EXPIRY_INCLUSIVE_TODAY) {
  const expiryKey = toUtcDateKey(expiryDate);
  const todayKey = toUtcDateKey(referenceDate);
  if (!expiryKey) return true;
  return inclusiveToday ? expiryKey < todayKey : expiryKey <= todayKey;
}
