import { describe, it, expect, beforeEach } from "vitest";
import { mockApi } from "@/mocks/mockApi";
import { isBatchExpired } from "@/lib/expiry";

describe("Expiry cutoff policy", () => {
  it("defaults to strict mode (expiring today is expired)", () => {
    expect(isBatchExpired("2026-12-20", new Date("2026-12-20T10:00:00Z"), false)).toBe(true);
    expect(isBatchExpired("2026-12-21", new Date("2026-12-20T10:00:00Z"), false)).toBe(false);
    expect(isBatchExpired("2026-12-19", new Date("2026-12-20T10:00:00Z"), false)).toBe(true);
  });

  it("supports inclusive-today mode when toggled later", () => {
    expect(isBatchExpired("2026-12-20", new Date("2026-12-20T10:00:00Z"), true)).toBe(false);
    expect(isBatchExpired("2026-12-19", new Date("2026-12-20T10:00:00Z"), true)).toBe(true);
  });
});

describe("Sri Durga Pharmacy — Phase 1 Mock API & Business Rules", () => {
  beforeEach(() => {
    localStorage.clear();
    mockApi.resetMockState();
  });

  it("lists all 8 seeded medicines with expired batches excluded from usableStock", async () => {
    const meds = await mockApi.getMedicines();
    expect(meds).toHaveLength(8);
    const para = meds.find((m) => m.name === "Paracetamol 500mg");
    // PARA-EXP01 (30 expired) excluded; PARA-26A (100) + PARA-27B (400) = 500 usable
    expect(para.usableStock).toBe(500);
    expect(para.expiredStock).toBe(30);
    expect(para.minStockLevel).toBe(10);
  });

  it("rejects invalid login and registers customers only (never staff/admin)", async () => {
    await expect(
      mockApi.login({ email: "admin@sridurgapharmacy.local", password: "wrong" }),
    ).rejects.toThrow("Invalid email or password");

    const { user } = await mockApi.register({
      name: "Test Buyer",
      email: "buyer@example.com",
      password: "Password1",
      role: "admin", // should be ignored
    });
    expect(user.role).toBe("customer");

    // Duplicate email rejected
    await expect(
      mockApi.register({ name: "Dup", email: "buyer@example.com", password: "Password1" }),
    ).rejects.toThrow("already exists");
  });

  it("enforces admin-only medicine, price, staff, and stock edits", async () => {
    // Customer cannot create medicine or staff or see inventory
    await mockApi.login({ email: "customer@sridurgapharmacy.local", password: "Customer@123" });
    await expect(
      mockApi.createMedicine({ name: "X", manufacturer: "Y", category: "Other", unit: "Pack", price: 10 }),
    ).rejects.toThrow("permission");
    await expect(mockApi.getInventory()).rejects.toThrow("permission");
    await expect(
      mockApi.createStaff({ name: "S", email: "s@x.com", password: "Password1" }),
    ).rejects.toThrow("permission");

    // Staff can view inventory but cannot edit price, add medicine, or correct stock
    await mockApi.login({ email: "staff@sridurgapharmacy.local", password: "Staff@123" });
    const inv = await mockApi.getInventory();
    expect(inv.length).toBe(8);
    await expect(mockApi.updateMedicine("med-1", { price: 99 })).rejects.toThrow("permission");
    await expect(mockApi.correctBatch("bat-1-a", { quantity: 10, note: "nope" })).rejects.toThrow("permission");
    await expect(mockApi.deleteMedicine("med-1")).rejects.toThrow("permission");
  });

  it("validates medicine fields, supports Rx toggle, and soft-deletes preserving history", async () => {
    await mockApi.login({ email: "admin@sridurgapharmacy.local", password: "Admin@123" });

    // Negative price rejected
    await expect(
      mockApi.createMedicine({ name: "Bad", manufacturer: "M", category: "Other", unit: "Box", price: -5 }),
    ).rejects.toThrow("non-negative");

    // Toggle Rx off -> on
    const updated = await mockApi.updateMedicine("med-1", { requiresPrescription: true, minStockLevel: 25 });
    expect(updated.requiresPrescription).toBe(true);
    expect(updated.minStockLevel).toBe(25);

    // Soft delete hides from catalog but preserves stock movement history
    await mockApi.deleteMedicine("med-1");
    const meds = await mockApi.getMedicines();
    expect(meds.find((m) => m._id === "med-1")).toBeUndefined();
    const movements = await mockApi.getStockMovements({ medicineId: "med-1" });
    expect(movements.length).toBeGreaterThan(0);
  });

  it("requires manual correction reason, prevents negative stock, and logs stock history", async () => {
    await mockApi.login({ email: "admin@sridurgapharmacy.local", password: "Admin@123" });

    await expect(mockApi.correctBatch("bat-1-a", { quantity: 90, note: "   " })).rejects.toThrow("reason");
    await expect(mockApi.correctBatch("bat-1-a", { quantity: -1, note: "oops" })).rejects.toThrow("negative");

    await mockApi.correctBatch("bat-1-a", { quantity: 80, note: "Audit adjustment" });
    const history = await mockApi.getStockMovements({ medicineId: "med-1", reason: "MANUAL_CORRECTION" });
    expect(history[0].change).toBe(-20);
    expect(history[0].quantityBefore).toBe(100);
    expect(history[0].quantityAfter).toBe(80);
    expect(history[0].note).toBe("Audit adjustment");
    expect(history[0].performedByName).toBe("Store Admin");
  });

  it("isolates customer orders and prescriptions strictly to owner", async () => {
    await mockApi.login({ email: "customer@sridurgapharmacy.local", password: "Customer@123" });
    const myOrders = await mockApi.getMyOrders();
    expect(myOrders.every((o) => o.customerId === "usr-cust-1")).toBe(true);

    // ord-4 belongs to customer2 -> forbidden
    await expect(mockApi.getOrderById("ord-4")).rejects.toThrow("own orders");
  });

  it("blocks Rx order without prescription and keeps stock unchanged on placement", async () => {
    await mockApi.login({ email: "customer@sridurgapharmacy.local", password: "Customer@123" });

    await expect(
      mockApi.placeOrder({ items: [{ medicineId: "med-2", quantity: 1 }] }),
    ).rejects.toThrow("prescription upload is required");

    const before = (await mockApi.getMedicineById("med-1")).usableStock;
    const order = await mockApi.placeOrder({
      items: [{ medicineId: "med-1", quantity: 120 }],
    });
    expect(order.status).toBe("Placed");
    const after = (await mockApi.getMedicineById("med-1")).usableStock;
    expect(after).toBe(before); // Stock NOT deducted at placement
  });

  it("enforces 2-step approval for Rx orders and mandatory approval for non-Rx orders", async () => {
    await mockApi.login({ email: "staff@sridurgapharmacy.local", password: "Staff@123" });

    // Non-Rx order ord-1 is Placed -> cannot bill directly
    await expect(mockApi.billOrder("ord-1")).rejects.toThrow("Approved");

    // Rx order ord-2 has Pending prescription -> cannot approve order yet
    await expect(mockApi.approveOrder("ord-2")).rejects.toThrow("Approve the uploaded prescription");

    // Step 1: approve prescription -> order MUST remain Placed (2-step rule!)
    await mockApi.reviewPrescription("rx-1", { status: "Approved" });
    const stillPlaced = await mockApi.getOrderById("ord-2");
    expect(stillPlaced.status).toBe("Placed");

    // Step 2: approve order -> now Approved
    const approved = await mockApi.approveOrder("ord-2");
    expect(approved.status).toBe("Approved");
  });

  it("bills FEFO skipping expired batches, warns on low stock without blocking, and prevents double-billing", async () => {
    await mockApi.login({ email: "customer@sridurga" + "pharmacy.local", password: "Customer@123" });
    // Order 120 of Paracetamol: should take 100 from PARA-26A (earliest valid, skipping PARA-EXP01!) + 20 from PARA-27B
    const multiBatchOrder = await mockApi.placeOrder({
      items: [{ medicineId: "med-1", quantity: 120 }],
    });

    await mockApi.login({ email: "staff@sridurgapharmacy.local", password: "Staff@123" });
    await mockApi.approveOrder(multiBatchOrder._id);
    const billedMulti = await mockApi.billOrder(multiBatchOrder._id);
    expect(billedMulti.items[0].allocations.map((a) => ({ batch: a.batchNumber, qty: a.quantity }))).toEqual([
      { batch: "PARA-26A", qty: 100 },
      { batch: "PARA-27B", qty: 20 },
    ]);

    // Double billing rejected
    await expect(mockApi.billOrder(multiBatchOrder._id)).rejects.toThrow("Approved");

    // ord-3 requests 4 of Amoxicillin (12 usable, min 10) -> remaining 8 <= 10 -> warning, NOT blocked!
    const preview = await mockApi.getBillPreview("ord-3");
    expect(preview.canBill).toBe(true);
    expect(preview.lowStockWarnings).toHaveLength(1);
    expect(preview.lowStockWarnings[0].remainingQuantity).toBe(8);

    const billedLow = await mockApi.billOrder("ord-3");
    expect(billedLow.status).toBe("Billed");
    expect(billedLow.lowStockWarnings[0].remainingQuantity).toBe(8);

    // Check low-stock list now includes Amoxicillin (8 <= 10) and Azithromycin (8 <= 10)
    const lowStock = await mockApi.getLowStock();
    expect(lowStock.map((m) => m._id).sort()).toEqual(["med-2", "med-6"]);
  });

  it("blocks billing when usable non-expired stock is insufficient", async () => {
    await mockApi.login({ email: "customer@sridurgapharmacy.local", password: "Customer@123" });
    // Paracetamol has 500 usable (and 30 expired) -> order 520 cannot be billed even though total physical is 530!
    const overOrder = await mockApi.placeOrder({
      items: [{ medicineId: "med-1", quantity: 520 }],
    });

    await mockApi.login({ email: "staff@sridurgapharmacy.local", password: "Staff@123" });
    await mockApi.approveOrder(overOrder._id);
    const preview = await mockApi.getBillPreview(overOrder._id);
    expect(preview.canBill).toBe(false);
    await expect(mockApi.billOrder(overOrder._id)).rejects.toThrow("Insufficient usable");
  });
});
