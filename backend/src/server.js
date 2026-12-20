import { env } from "./config/env.js";
import { connectDB } from "./config/db.js";
import { seedDatabase } from "./scripts/seed.js";
import { createApp } from "./app.js";

async function start() {
  const conn = await connectDB();
  console.log(`Connected to MongoDB database: ${conn.db.databaseName}`);

  const seedResult = await seedDatabase();
  if (seedResult.medicinesCreated > 0) {
    console.log(
      `Seeded ${seedResult.medicinesCreated} medicines and ${seedResult.batchesCreated} batches.`,
    );
  }
  if (seedResult.adminUser) {
    console.log(`Admin account ready: ${seedResult.adminUser.email}`);
  } else {
    console.warn("WARNING: SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD not set in .env");
  }

  const app = createApp();
  app.listen(env.PORT, () => {
    console.log(`Sri Durga Pharmacy API (Phase 3 Mongoose) listening on http://localhost:${env.PORT}`);
    console.log(`CORS allowed origin: ${env.CORS_ORIGIN}`);
    console.log(`Expiry policy EXPIRY_INCLUSIVE_TODAY=${env.EXPIRY_INCLUSIVE_TODAY}`);
  });
}

start().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
