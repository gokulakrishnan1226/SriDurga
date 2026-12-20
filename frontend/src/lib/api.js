const API_BASE = import.meta.env.VITE_API_BASE_URL || "";

export class ApiError extends Error {
  constructor(status, code, message, details = null) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function request(path, { method = "GET", body, formData } = {}) {
  const headers = {};
  let reqBody;

  if (formData) {
    reqBody = formData;
  } else if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    reqBody = JSON.stringify(body);
  }

  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers,
    body: reqBody,
    credentials: "include",
  });

  const contentType = res.headers.get("content-type") || "";
  const data = contentType.includes("application/json") ? await res.json() : null;

  if (!res.ok) {
    const err = data?.error || {};
    throw new ApiError(
      res.status,
      err.code || "REQUEST_FAILED",
      err.message || `Request failed (${res.status})`,
      err.details || null,
    );
  }

  return data;
}

export const api = {
  // --- Auth ---
  register: (payload) => request("/api/auth/register", { method: "POST", body: payload }),
  login: (payload) => request("/api/auth/login", { method: "POST", body: payload }),
  logout: () => request("/api/auth/logout", { method: "POST" }),
  me: () => request("/api/auth/me"),

  // --- Admin Staff ---
  listStaff: () => request("/api/admin/staff"),
  createStaff: (payload) => request("/api/admin/staff", { method: "POST", body: payload }),

  // --- Medicines ---
  getMedicines: ({ search = "", category = "" } = {}) => {
    const params = new URLSearchParams();
    if (search) params.set("search", search);
    if (category && category !== "All") params.set("category", category);
    const qs = params.toString();
    return request(`/api/medicines${qs ? `?${qs}` : ""}`);
  },
  getMedicineById: (id) => request(`/api/medicines/${encodeURIComponent(id)}`),
  createMedicine: (payload) => request("/api/medicines", { method: "POST", body: payload }),
  updateMedicine: (id, payload) =>
    request(`/api/medicines/${encodeURIComponent(id)}`, { method: "PUT", body: payload }),
  deleteMedicine: (id) => request(`/api/medicines/${encodeURIComponent(id)}`, { method: "DELETE" }),

  // --- Inventory ---
  getInventory: () => request("/api/inventory"),
  getLowStock: () => request("/api/inventory/low-stock"),
  getStockMovements: ({ medicineId = "", reason = "" } = {}) => {
    const params = new URLSearchParams();
    if (medicineId) params.set("medicineId", medicineId);
    if (reason) params.set("reason", reason);
    const qs = params.toString();
    return request(`/api/inventory/movements${qs ? `?${qs}` : ""}`);
  },
  addBatch: (medicineId, payload) =>
    request(`/api/inventory/medicines/${encodeURIComponent(medicineId)}/batches`, {
      method: "POST",
      body: payload,
    }),
  correctBatch: (batchId, payload) =>
    request(`/api/inventory/batches/${encodeURIComponent(batchId)}`, {
      method: "PATCH",
      body: payload,
    }),

  // --- Prescriptions ---
  uploadPrescription: (file) => {
    const formData = new FormData();
    formData.append("file", file);
    return request("/api/prescriptions", { method: "POST", formData });
  },
  reviewPrescription: (prescriptionId, payload) =>
    request(`/api/prescriptions/${encodeURIComponent(prescriptionId)}/review`, {
      method: "PATCH",
      body: payload,
    }),

  // --- Orders & Billing ---
  placeOrder: (payload) => request("/api/orders", { method: "POST", body: payload }),
  getMyOrders: () => request("/api/orders/my"),
  getAllOrders: ({ status = "" } = {}) => {
    const params = new URLSearchParams();
    if (status && status !== "All") params.set("status", status);
    const qs = params.toString();
    return request(`/api/orders${qs ? `?${qs}` : ""}`);
  },
  getOrderById: (id) => request(`/api/orders/${encodeURIComponent(id)}`),
  approveOrder: (id) => request(`/api/orders/${encodeURIComponent(id)}/approve`, { method: "PATCH" }),
  rejectOrder: (id, payload = {}) =>
    request(`/api/orders/${encodeURIComponent(id)}/reject`, { method: "PATCH", body: payload }),
  getBillPreview: (id) => request(`/api/orders/${encodeURIComponent(id)}/bill-preview`),
  billOrder: (id) => request(`/api/orders/${encodeURIComponent(id)}/bill`, { method: "POST" }),
};
