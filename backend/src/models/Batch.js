import mongoose from "mongoose";

const batchSchema = new mongoose.Schema(
  {
    medicineId: { type: mongoose.Schema.Types.ObjectId, ref: "Medicine", required: true },
    batchNumber: { type: String, required: true, trim: true, uppercase: true, maxlength: 60 },
    expiryDate: { type: Date, required: true },
    quantity: {
      type: Number,
      required: true,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: "Batch quantity must be a whole number.",
      },
    },
  },
  { timestamps: true },
);

batchSchema.index({ medicineId: 1, batchNumber: 1 }, { unique: true });
batchSchema.index({ medicineId: 1, expiryDate: 1 });

export const Batch = mongoose.model("Batch", batchSchema);
