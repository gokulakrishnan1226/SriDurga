import mongoose from "mongoose";

const medicineSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 150 },
    manufacturer: { type: String, required: true, trim: true, maxlength: 120 },
    category: { type: String, required: true, trim: true, maxlength: 80 },
    unit: { type: String, required: true, trim: true, maxlength: 60 },
    description: { type: String, trim: true, maxlength: 500, default: "" },
    price: { type: Number, required: true, min: 0 },
    requiresPrescription: { type: Boolean, default: false },
    minStockLevel: {
      type: Number,
      required: true,
      default: 10,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: "Minimum stock level must be a whole number.",
      },
    },
    isDeleted: { type: Boolean, default: false },
  },
  { timestamps: true },
);

medicineSchema.index({ name: "text", manufacturer: "text" });
medicineSchema.index({ category: 1, isDeleted: 1 });

export const Medicine = mongoose.model("Medicine", medicineSchema);
