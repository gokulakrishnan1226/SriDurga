import mongoose from "mongoose";

const allocationSchema = new mongoose.Schema(
  {
    batchId: { type: mongoose.Schema.Types.ObjectId, ref: "Batch", required: true },
    batchNumber: { type: String, required: true },
    expiryDate: { type: Date, required: true },
    quantity: { type: Number, required: true, min: 1 },
  },
  { _id: false },
);

const orderItemSchema = new mongoose.Schema(
  {
    medicineId: { type: mongoose.Schema.Types.ObjectId, ref: "Medicine", required: true },
    name: { type: String, required: true },
    manufacturer: { type: String, required: true },
    unit: { type: String, required: true },
    requiresPrescription: { type: Boolean, default: false },
    unitPrice: { type: Number, required: true, min: 0 },
    quantity: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: Number.isInteger,
        message: "Order item quantity must be a whole number.",
      },
    },
    lineTotal: { type: Number, required: true, min: 0 },
    allocations: { type: [allocationSchema], default: [] },
  },
  { _id: false },
);

const lowStockWarningSchema = new mongoose.Schema(
  {
    medicineId: { type: mongoose.Schema.Types.ObjectId, ref: "Medicine", required: true },
    name: { type: String, required: true },
    remainingQuantity: { type: Number, required: true, min: 0 },
    minStockLevel: { type: Number, required: true, min: 0 },
  },
  { _id: false },
);

const orderSchema = new mongoose.Schema(
  {
    orderNumber: { type: String, required: true, unique: true },
    customerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    items: { type: [orderItemSchema], required: true },
    requiresPrescription: { type: Boolean, default: false },
    prescriptionId: { type: mongoose.Schema.Types.ObjectId, ref: "Prescription", default: null },
    status: {
      type: String,
      enum: ["Placed", "Approved", "Rejected", "Billed"],
      default: "Placed",
    },
    totalAmount: { type: Number, required: true, min: 0 },
    rejectionReason: { type: String, trim: true, maxlength: 300, default: "" },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    approvedAt: { type: Date, default: null },
    rejectedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    rejectedAt: { type: Date, default: null },
    billedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    billedAt: { type: Date, default: null },
    lowStockWarnings: { type: [lowStockWarningSchema], default: [] },
  },
  { timestamps: true },
);

orderSchema.index({ customerId: 1, createdAt: -1 });
orderSchema.index({ status: 1, createdAt: -1 });

export const Order = mongoose.model("Order", orderSchema);
