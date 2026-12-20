import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import mongoose from "mongoose";
import { env } from "../src/config/env.js";
import { connectDB, disconnectDB } from "../src/config/db.js";
import { seedDatabase } from "../src/scripts/seed.js";
import { createApp } from "../src/app.js";
import { User } from "../src/models/User.js";
import { Medicine } from "../src/models/Medicine.js";
import { Batch } from "../src/models/Batch.js";
import { StockMovement } from "../src/models/StockMovement.js";
import { Prescription } from "../src/models/Prescription.js";
import { Order } from "../src/models/Order.js";
import { Counter } from "../src/models/Counter.js";

let server;
let baseUrl;
let medParaId;
let medAmoxId;
let batchParaAId;

const TEST_DB_NAME = "sri_durga_pharmacy_test";

// Helper that holds an isolated cookie jar per actor
function createClient() {
  let cookie = "";
  return {
    async request(method, urlPath, { body, formData, headers = {} } = {}) {
      const reqHeaders = { ...headers };
      if (cookie) reqHeaders.Cookie = cookie;
      let reqBody;
      if (formData) {
        reqBody = formData;
      } else if (body !== undefined) {
        reqHeaders["Content-Type"] = "application/json";
        reqBody = JSON.stringify(body);
      }
      const res = await fetch(`${baseUrl}${urlPath}`, { method, headers: reqHeaders, body: reqBody });
      const setCookie = res.headers.get("set-cookie");
      if (setCookie) {
        cookie = setCookie.split(";")[0];
      }
      const contentType = res.headers.get("content-type") || "";
      const data = contentType.includes("application/json") ? await res.json() : await res.text();
      return { status: res.status, data, headers: res.headers };
    },
  };
}

// Valid minimal 1x1 PNG buffer
const TINY_PNG = Buffer.from(
  "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082",
  "hex",
);

before(async () => {
  await connectDB(env.MONGO_URI, TEST_DB_NAME);
  await Promise.all([
    User.init(),
    Medicine.init(),
    Batch.init(),
    StockMovement.init(),
    Prescription.init(),
    Order.init(),
    Counter.init(),
  ]);

  const app = createApp();
  await new Promise((resolve) => {
    server = app.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      baseUrl = `http://127.0.0.1:${port}`;
      resolve();
    });
  });
});

after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  if (mongoose.connection.readyState === 1 && mongoose.connection.db.databaseName === TEST_DB_NAME) {
    await mongoose.connection.db.dropDatabase();
  }
  await disconnectDB();

  if (fs.existsSync(env.UPLOADS_DIR)) {
    for (const f of fs.readdirSync(env.UPLOADS_DIR)) {
      if (f !== ".gitkeep") {
        fs.unlinkSync(path.join(env.UPLOADS_DIR, f));
      }
    }
  }
});

beforeEach(async () => {
  await Promise.all([
    User.deleteMany({}),
    Medicine.deleteMany({}),
    Batch.deleteMany({}),
    StockMovement.deleteMany({}),
    Prescription.deleteMany({}),
    Order.deleteMany({}),
    Counter.deleteMany({}),
  ]);

  await seedDatabase({
    adminName: "Test Admin",
    adminEmail: "admin@test.local",
    adminPassword: "AdminPassword1!",
  });

  const para = await Medicine.findOne({ name: "Paracetamol 500mg" });
  const amox = await Medicine.findOne({ name: "Amoxicillin 250mg" });
  const batchA = await Batch.findOne({ medicineId: para._id, batchNumber: "PARA-26A" });
  medParaId = String(para._id);
  medAmoxId = String(amox._id);
  batchParaAId = String(batchA._id);
});

async function setupActors() {
  const admin = createClient();
  const staff1 = createClient();
  const staff2 = createClient();
  const cust1 = createClient();
  const cust2 = createClient();

  const aRes = await admin.request("POST", "/api/auth/login", {
    body: { email: "admin@test.local", password: "AdminPassword1!" },
  });
  assert.equal(aRes.status, 200);
  assert.equal(aRes.data.user.role, "admin");
  assert.equal(aRes.data.user.passwordHash, undefined);

  const s1Create = await admin.request("POST", "/api/admin/staff", {
    body: { name: "Staff One", email: "staff1@test.local", password: "StaffPassword1!" },
  });
  assert.equal(s1Create.status, 201);
  assert.equal(s1Create.data.role, "staff");

  const s2Create = await admin.request("POST", "/api/admin/staff", {
    body: { name: "Staff Two", email: "staff2@test.local", password: "StaffPassword1!" },
  });
  assert.equal(s2Create.status, 201);

  assert.equal(
    (await staff1.request("POST", "/api/auth/login", { body: { email: "staff1@test.local", password: "StaffPassword1!" } })).status,
    200,
  );
  assert.equal(
    (await staff2.request("POST", "/api/auth/login", { body: { email: "staff2@test.local", password: "StaffPassword1!" } })).status,
    200,
  );

  const c1Res = await cust1.request("POST", "/api/auth/register", {
    body: { name: "Cust One", email: "cust1@test.local", password: "CustPassword1!", role: "admin" },
  });
  assert.equal(c1Res.status, 201);
  assert.equal(c1Res.data.user.role, "customer"); // Never escalates role

  const c2Res = await cust2.request("POST", "/api/auth/register", {
    body: { name: "Cust Two", email: "cust2@test.local", password: "CustPassword1!" },
  });
  assert.equal(c2Res.status, 201);

  return { admin, staff1, staff2, cust1, cust2 };
}

describe("Phase 3 Express + Mongoose + Atlas Transactions", () => {
  it("serves health check and 8 migrated seed medicines excluding expired batches", async () => {
    const anon = createClient();
    const health = await anon.request("GET", "/api/health");
    assert.equal(health.status, 200);
    assert.equal(health.data.mode, "mongodb-mongoose-phase3");

    const meds = await anon.request("GET", "/api/medicines");
    assert.equal(meds.status, 200);
    assert.equal(meds.data.length, 8);
    const para = meds.data.find((m) => m.name === "Paracetamol 500mg");
    assert.equal(para.usableStock, 500);
    assert.equal(para.expiredStock, 30);
    assert.equal(para.minStockLevel, 10);
  });

  it("enforces authentication (401), invalid ID handling (400), and RBAC (403)", async () => {
    const anon = createClient();
    assert.equal((await anon.request("GET", "/api/orders")).status, 401);
    assert.equal((await anon.request("GET", "/api/inventory")).status, 401);
    assert.equal((await anon.request("GET", "/api/medicines/not-an-object-id")).status, 400);

    const { staff1, cust1 } = await setupActors();

    assert.equal((await cust1.request("GET", "/api/inventory")).status, 403);
    assert.equal((await cust1.request("GET", "/api/orders")).status, 403);
    assert.equal(
      (await cust1.request("POST", "/api/admin/staff", { body: { name: "X", email: "x@x.com", password: "Password1!" } })).status,
      403,
    );
    assert.equal((await cust1.request("PUT", `/api/medicines/${medParaId}`, { body: { price: 1 } })).status, 403);

    assert.equal((await staff1.request("GET", "/api/inventory")).status, 200);
    assert.equal((await staff1.request("PUT", `/api/medicines/${medParaId}`, { body: { price: 1 } })).status, 403);
    assert.equal((await staff1.request("DELETE", `/api/medicines/${medParaId}`)).status, 403);
    assert.equal(
      (await staff1.request("PATCH", `/api/inventory/batches/${batchParaAId}`, { body: { quantity: 10, note: "nope" } })).status,
      403,
    );
  });

  it("validates medicine inputs, supports Rx toggle, and soft-deletes preserving history", async () => {
    const { admin } = await setupActors();

    const bad = await admin.request("POST", "/api/medicines", {
      body: { name: "", price: -50, stock: -10 },
    });
    assert.equal(bad.status, 400);

    const toggled = await admin.request("PUT", `/api/medicines/${medParaId}`, {
      body: { requiresPrescription: true, minStockLevel: 25 },
    });
    assert.equal(toggled.status, 200);
    assert.equal(toggled.data.requiresPrescription, true);
    assert.equal(toggled.data.minStockLevel, 25);

    const del = await admin.request("DELETE", `/api/medicines/${medParaId}`);
    assert.equal(del.status, 200);
    assert.equal((await admin.request("GET", `/api/medicines/${medParaId}`)).status, 404);

    const history = await admin.request("GET", `/api/inventory/movements?medicineId=${medParaId}`);
    assert.equal(history.status, 200);
    assert.ok(history.data.length > 0);
  });

  it("requires manual correction reason, prevents negative stock, and logs history atomically", async () => {
    const { admin } = await setupActors();

    assert.equal(
      (await admin.request("PATCH", `/api/inventory/batches/${batchParaAId}`, { body: { quantity: 90, note: "   " } })).status,
      400,
    );
    assert.equal(
      (await admin.request("PATCH", `/api/inventory/batches/${batchParaAId}`, { body: { quantity: -5, note: "oops" } })).status,
      400,
    );

    const ok = await admin.request("PATCH", `/api/inventory/batches/${batchParaAId}`, {
      body: { quantity: 80, note: "Damaged during audit" },
    });
    assert.equal(ok.status, 200);

    const hist = await admin.request(
      "GET",
      `/api/inventory/movements?medicineId=${medParaId}&reason=MANUAL_CORRECTION`,
    );
    assert.equal(hist.status, 200);
    assert.equal(hist.data[0].change, -20);
    assert.equal(hist.data[0].quantityBefore, 100);
    assert.equal(hist.data[0].quantityAfter, 80);
    assert.equal(hist.data[0].note, "Damaged during audit");
    assert.equal(hist.data[0].performedByName, "Test Admin");
  });

  it("enforces Rx upload validation, ownership isolation, and 2-step approval", async () => {
    const { staff1, cust1, cust2 } = await setupActors();

    const badForm = new FormData();
    badForm.append("file", new Blob(["hello"], { type: "text/plain" }), "bad.txt");
    assert.equal((await cust1.request("POST", "/api/prescriptions", { formData: badForm })).status, 400);

    assert.equal(
      (await cust1.request("POST", "/api/orders", { body: { items: [{ medicineId: medAmoxId, quantity: 4 }] } })).status,
      400,
    );

    const okForm = new FormData();
    okForm.append("file", new Blob([TINY_PNG], { type: "image/png" }), "rx.png");
    const rxRes = await cust1.request("POST", "/api/prescriptions", { formData: okForm });
    assert.equal(rxRes.status, 201);
    const rxId = rxRes.data._id;

    assert.equal((await cust2.request("GET", `/api/prescriptions/${rxId}`)).status, 403);
    assert.equal((await cust2.request("GET", `/api/prescriptions/${rxId}/file`)).status, 403);
    assert.equal((await cust1.request("GET", `/api/prescriptions/${rxId}/file`)).status, 200);
    assert.equal((await staff1.request("GET", `/api/prescriptions/${rxId}/file`)).status, 200);

    const ordRes = await cust1.request("POST", "/api/orders", {
      body: { items: [{ medicineId: medAmoxId, quantity: 4, unitPrice: 0.01 }], prescriptionId: rxId },
    });
    assert.equal(ordRes.status, 201);
    assert.equal(ordRes.data.totalAmount, 480);
    assert.equal(ordRes.data.status, "Placed");

    assert.equal((await cust2.request("GET", `/api/orders/${ordRes.data._id}`)).status, 403);
    assert.equal((await staff1.request("PATCH", `/api/orders/${ordRes.data._id}/approve`)).status, 409);

    // Step 1: approve prescription -> order MUST remain Placed
    const rxApp = await staff1.request("PATCH", `/api/prescriptions/${rxId}/review`, {
      body: { status: "Approved" },
    });
    assert.equal(rxApp.status, 200);
    assert.equal((await staff1.request("GET", `/api/orders/${ordRes.data._id}`)).data.status, "Placed");

    // Step 2: approve order
    const ordApp = await staff1.request("PATCH", `/api/orders/${ordRes.data._id}/approve`);
    assert.equal(ordApp.status, 200);
    assert.equal(ordApp.data.status, "Approved");
  });

  it("bills FEFO skipping expired batches, warns without blocking, and prevents double-billing same order", async () => {
    const { staff1, staff2, cust1 } = await setupActors();

    const ordRes = await cust1.request("POST", "/api/orders", {
      body: { items: [{ medicineId: medParaId, quantity: 120 }] },
    });
    const orderId = ordRes.data._id;

    // Stock unchanged after placement
    assert.equal((await cust1.request("GET", `/api/medicines/${medParaId}`)).data.usableStock, 500);
    // Cannot bill directly from Placed
    assert.equal((await staff1.request("POST", `/api/orders/${orderId}/bill`)).status, 409);

    await staff1.request("PATCH", `/api/orders/${orderId}/approve`);

    // Two different staff bill the SAME order simultaneously via real MongoDB transactions
    const [b1, b2] = await Promise.all([
      staff1.request("POST", `/api/orders/${orderId}/bill`),
      staff2.request("POST", `/api/orders/${orderId}/bill`),
    ]);
    assert.deepEqual([b1.status, b2.status].sort(), [200, 409]);

    const winner = b1.status === 200 ? b1.data : b2.data;
    assert.deepEqual(
      winner.items[0].allocations.map((a) => ({ batch: a.batchNumber, qty: a.quantity })),
      [
        { batch: "PARA-26A", qty: 100 },
        { batch: "PARA-27B", qty: 20 },
      ],
    );
    assert.equal((await cust1.request("GET", `/api/medicines/${medParaId}`)).data.usableStock, 380);

    // Non-blocking low-stock warning (Amoxicillin has 12 usable, min 10; order 4 -> 8 left)
    const okForm = new FormData();
    okForm.append("file", new Blob([TINY_PNG], { type: "image/png" }), "rx2.png");
    const rx = await cust1.request("POST", "/api/prescriptions", { formData: okForm });
    const lowOrd = await cust1.request("POST", "/api/orders", {
      body: { items: [{ medicineId: medAmoxId, quantity: 4 }], prescriptionId: rx.data._id },
    });
    await staff1.request("PATCH", `/api/prescriptions/${rx.data._id}/review`, { body: { status: "Approved" } });
    await staff1.request("PATCH", `/api/orders/${lowOrd.data._id}/approve`);
    const preview = await staff1.request("GET", `/api/orders/${lowOrd.data._id}/bill-preview`);
    assert.equal(preview.data.canBill, true);
    assert.equal(preview.data.lowStockWarnings[0].remainingQuantity, 8);
    const billedLow = await staff1.request("POST", `/api/orders/${lowOrd.data._id}/bill`);
    assert.equal(billedLow.status, 200);
    assert.equal(billedLow.data.lowStockWarnings[0].remainingQuantity, 8);
  });

  it("prevents stock from going below zero when two staff simultaneously bill two DIFFERENT orders competing for the same last batch", async () => {
    const { staff1, staff2, cust1, cust2 } = await setupActors();

    // Paracetamol has 500 usable stock (and 30 expired). Both orders request 350 (total 700 > 500).
    const [o1, o2] = await Promise.all([
      cust1.request("POST", "/api/orders", { body: { items: [{ medicineId: medParaId, quantity: 350 }] } }),
      cust2.request("POST", "/api/orders", { body: { items: [{ medicineId: medParaId, quantity: 350 }] } }),
    ]);
    assert.equal(o1.status, 201);
    assert.equal(o2.status, 201);

    await Promise.all([
      staff1.request("PATCH", `/api/orders/${o1.data._id}/approve`),
      staff2.request("PATCH", `/api/orders/${o2.data._id}/approve`),
    ]);

    // Race both transactions against Atlas simultaneously
    const [r1, r2] = await Promise.all([
      staff1.request("POST", `/api/orders/${o1.data._id}/bill`),
      staff2.request("POST", `/api/orders/${o2.data._id}/bill`),
    ]);
    assert.deepEqual([r1.status, r2.status].sort(), [200, 409]);

    // Winning order deducted 350 -> 150 usable left; losing order stayed Approved with ZERO partial deduction
    const paraAfter = (await cust1.request("GET", `/api/medicines/${medParaId}`)).data;
    assert.equal(paraAfter.usableStock, 150);
    assert.equal(paraAfter.expiredStock, 30);

    const loserId = r1.status === 409 ? o1.data._id : o2.data._id;
    const loser = (await staff1.request("GET", `/api/orders/${loserId}`)).data;
    assert.equal(loser.status, "Approved");

    // Verify no batch in MongoDB ever went negative
    const negativeBatches = await Batch.find({ quantity: { $lt: 0 } });
    assert.equal(negativeBatches.length, 0);
  });
});
