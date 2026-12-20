import mongoose from "mongoose";

const stockMovementSchema = new mongoose.Schema(
  {
    medicineId: { type: mongoose.Schema.Types.ObjectId, ref: "Medicine", required: true },
    batchId: { type: mongoose.Schema.Types.ObjectId, ref: "Batch", required: true },
    batchNumber: { type: String, required: true, trim: true },
    change: {
      type: Number,
      required: true,
      validate: {
        validator: Number.isInteger,
        message: "Stock change must be a whole number.",
      },
    },
    quantityBefore: { type: Number, required: true, min: 0 },
    quantityAfter: { type: Number, required: true, min: 0 },
    reason: {
      type: String,
      enum: ["INITIAL_STOCK", "BATCH_ADDED", "MANUAL_CORRECTION", "BILLED_ORDER"],
      required: true,
    },
    note: { type: String, trim: true, maxlength: 300, default: "" },
    orderId: { type: mongoose.Schema.Types.ObjectId, ref: "Order", default: null },
    performedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    performedAt: { type: Date, required: true, default: Date.now },
  },
  { timestamps: false },
);

stockMovementSchema.index({ medicineId: 1, performedAt: -1 });
stockMovementSchema.index({ batchId: 1, performedAt: -1 });
stockMovementSchema.index({ orderId: 1 });

export const StockMovement = mongoose.model("StockMovement", stockMovementSchema);
