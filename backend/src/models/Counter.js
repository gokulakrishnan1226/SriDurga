import mongoose from "mongoose";

const counterSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  seq: { type: Number, default: 0 },
});

export const Counter = mongoose.model("Counter", counterSchema);

export async function nextOrderNumber(session = null) {
  const year = new Date().getFullYear();
  const key = `order-${year}`;
  const doc = await Counter.findByIdAndUpdate(
    key,
    { $inc: { seq: 1 } },
    { returnDocument: "after", upsert: true, ...(session ? { session } : {}) },
  );
  return `ORD-${year}-${String(doc.seq).padStart(4, "0")}`;
}
