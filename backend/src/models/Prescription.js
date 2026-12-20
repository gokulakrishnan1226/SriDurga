import mongoose from "mongoose";

const prescriptionSchema = new mongoose.Schema(
  {
    customerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    orderId: { type: mongoose.Schema.Types.ObjectId, ref: "Order", default: null },
    originalFilename: { type: String, required: true },
    storedFilename: { type: String, required: true },
    mimeType: {
      type: String,
      enum: ["image/jpeg", "image/png", "application/pdf"],
      required: true,
    },
    sizeBytes: { type: Number, required: true, max: 5 * 1024 * 1024 },
    status: {
      type: String,
      enum: ["Pending", "Approved", "Rejected"],
      default: "Pending",
    },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    reviewedAt: { type: Date, default: null },
    rejectionReason: { type: String, trim: true, maxlength: 300, default: "" },
  },
  { timestamps: true },
);

prescriptionSchema.index({ customerId: 1, createdAt: -1 });
prescriptionSchema.index({ orderId: 1 });

export const Prescription = mongoose.model("Prescription", prescriptionSchema);
