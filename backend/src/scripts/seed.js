import bcrypt from "bcryptjs";
import { env } from "../config/env.js";
import { connectDB, disconnectDB } from "../config/db.js";
import { User } from "../models/User.js";
import { Medicine } from "../models/Medicine.js";
import { Batch } from "../models/Batch.js";
import { StockMovement } from "../models/StockMovement.js";

function dateUtcDaysFromNow(days) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return new Date(`${d.toISOString().slice(0, 10)}T00:00:00.000Z`);
}

// Exact 8 medicines migrated from original backend/src/main/java/com/sridurga/pharmahub/config/DataInitializer.java
export const ORIGINAL_SEED_MEDICINES = [
  {
    name: "Paracetamol 500mg",
    manufacturer: "Sun Pharma",
    category: "Pain Relief",
    price: 45,
    unit: "Strip of 10",
    description: "For fever and mild pain relief",
    requiresPrescription: false,
    minStockLevel: 10,
    batches: [
      { batchNumber: "PARA-EXP01", expiryDateOffsetDays: -30, quantity: 30 },
      { batchNumber: "PARA-26A", expiryDateOffsetDays: 60, quantity: 100 },
      { batchNumber: "PARA-27B", expiryDateOffsetDays: 360, quantity: 400 },
    ],
  },
  {
    name: "Amoxicillin 250mg",
    manufacturer: "Cipla",
    category: "Antibiotics",
    price: 120,
    unit: "Strip of 10",
    description: "Broad-spectrum antibiotic",
    requiresPrescription: true,
    minStockLevel: 10,
    batches: [{ batchNumber: "AMOX-26A", expiryDateOffsetDays: 90, quantity: 12 }],
  },
  {
    name: "Omeprazole 20mg",
    manufacturer: "Dr. Reddy's",
    category: "Gastric",
    price: 85,
    unit: "Strip of 15",
    description: "For acidity and ulcers",
    requiresPrescription: false,
    minStockLevel: 10,
    batches: [{ batchNumber: "OMEP-26A", expiryDateOffsetDays: 240, quantity: 400 }],
  },
  {
    name: "Cetirizine 10mg",
    manufacturer: "Lupin",
    category: "Allergy",
    price: 35,
    unit: "Strip of 10",
    description: "Antihistamine for allergies",
    requiresPrescription: false,
    minStockLevel: 10,
    batches: [{ batchNumber: "CETI-26A", expiryDateOffsetDays: 300, quantity: 600 }],
  },
  {
    name: "Metformin 500mg",
    manufacturer: "USV",
    category: "Diabetes",
    price: 55,
    unit: "Strip of 10",
    description: "For type 2 diabetes management",
    requiresPrescription: true,
    minStockLevel: 10,
    batches: [{ batchNumber: "METF-26A", expiryDateOffsetDays: 270, quantity: 450 }],
  },
  {
    name: "Azithromycin 500mg",
    manufacturer: "Zydus",
    category: "Antibiotics",
    price: 180,
    unit: "Strip of 3",
    description: "Macrolide antibiotic",
    requiresPrescription: true,
    minStockLevel: 10,
    batches: [{ batchNumber: "AZIT-26A", expiryDateOffsetDays: 75, quantity: 8 }],
  },
  {
    name: "Pantoprazole 40mg",
    manufacturer: "Mankind",
    category: "Gastric",
    price: 95,
    unit: "Strip of 10",
    description: "Proton pump inhibitor",
    requiresPrescription: false,
    minStockLevel: 10,
    batches: [{ batchNumber: "PANT-26A", expiryDateOffsetDays: 330, quantity: 350 }],
  },
  {
    name: "Vitamin D3 60000 IU",
    manufacturer: "Abbott",
    category: "Vitamins",
    price: 120,
    unit: "Pack of 4",
    description: "Weekly vitamin D supplement",
    requiresPrescription: false,
    minStockLevel: 10,
    batches: [{ batchNumber: "VITD-26A", expiryDateOffsetDays: 400, quantity: 250 }],
  },
];

export async function seedDatabase({
  adminName = env.SEED_ADMIN_NAME,
  adminEmail = env.SEED_ADMIN_EMAIL,
  adminPassword = env.SEED_ADMIN_PASSWORD,
} = {}) {
  let adminUser = null;
  if (adminEmail && adminPassword) {
    const cleanEmail = adminEmail.trim().toLowerCase();
    adminUser = await User.findOne({ email: cleanEmail });
    if (!adminUser) {
      const passwordHash = await bcrypt.hash(adminPassword, 10);
      adminUser = await User.create({
        name: adminName || "Store Admin",
        email: cleanEmail,
        passwordHash,
        role: "admin",
        phone: "",
        createdBy: null,
      });
    }
  }

  let medicinesCreated = 0;
  let batchesCreated = 0;

  const existingMedCount = await Medicine.countDocuments();
  if (existingMedCount === 0 && adminUser) {
    for (const item of ORIGINAL_SEED_MEDICINES) {
      const { batches, ...medFields } = item;
      const med = await Medicine.create({ ...medFields, isDeleted: false });
      medicinesCreated++;

      for (const b of batches) {
        const batch = await Batch.create({
          medicineId: med._id,
          batchNumber: b.batchNumber,
          expiryDate: dateUtcDaysFromNow(b.expiryDateOffsetDays),
          quantity: b.quantity,
        });
        batchesCreated++;
        await StockMovement.create({
          medicineId: med._id,
          batchId: batch._id,
          batchNumber: batch.batchNumber,
          change: batch.quantity,
          quantityBefore: 0,
          quantityAfter: batch.quantity,
          reason: "INITIAL_STOCK",
          note: "Migrated seed batch from original DataInitializer.java",
          orderId: null,
          performedBy: adminUser._id,
          performedAt: new Date(),
        });
      }
    }
  }

  return { adminUser, medicinesCreated, batchesCreated };
}

// Run directly via: node src/scripts/seed.js
const isDirectRun = process.argv[1] && process.argv[1].endsWith("seed.js");
if (isDirectRun) {
  connectDB()
    .then(async (conn) => {
      console.log(`Connected to MongoDB database: ${conn.db.databaseName}`);
      const res = await seedDatabase();
      console.log(
        `Seed complete: admin=${res.adminUser ? res.adminUser.email : "skipped (env missing)"}, medicinesCreated=${res.medicinesCreated}, batchesCreated=${res.batchesCreated}`,
      );
      await disconnectDB();
    })
    .catch(async (err) => {
      console.error("Seed failed:", err);
      await disconnectDB();
      process.exit(1);
    });
}
