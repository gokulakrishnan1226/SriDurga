import mongoose from "mongoose";

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ["admin", "staff", "customer"], required: true, index: true },
    phone: { type: String, trim: true, default: "" },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true },
);

userSchema.methods.toSafeJSON = function () {
  return {
    _id: String(this._id),
    name: this.name,
    email: this.email,
    role: this.role,
    phone: this.phone || "",
    createdBy: this.createdBy ? String(this.createdBy) : null,
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };
};

export const User = mongoose.model("User", userSchema);
