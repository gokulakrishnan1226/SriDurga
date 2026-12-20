import { AppError } from "../utils/errors.js";

export function notFoundHandler(_req, res) {
  res.status(404).json({
    error: {
      code: "NOT_FOUND",
      message: "Endpoint not found.",
    },
  });
}

export function errorHandler(err, _req, res, _next) {
  if (err instanceof AppError) {
    return res.status(err.status).json({
      error: {
        code: err.code,
        message: err.message,
        ...(err.details ? { details: err.details } : {}),
      },
    });
  }

  // MongoDB duplicate key
  if (err?.code === 11000) {
    const fields = Object.keys(err.keyPattern || {});
    const message = fields.includes("email")
      ? "An account with this email already exists."
      : fields.includes("batchNumber")
        ? "This batch number already exists for this medicine."
        : "Duplicate record conflict.";
    return res.status(409).json({
      error: {
        code: "DUPLICATE_KEY",
        message,
      },
    });
  }

  // Mongoose invalid ObjectId cast
  if (err?.name === "CastError") {
    return res.status(400).json({
      error: {
        code: "INVALID_ID",
        message: "Invalid resource identifier.",
      },
    });
  }

  // Mongoose validation error
  if (err?.name === "ValidationError") {
    const firstMsg = Object.values(err.errors || {})[0]?.message || "Validation failed.";
    return res.status(400).json({
      error: {
        code: "VALIDATION_ERROR",
        message: firstMsg,
      },
    });
  }

  // MongoDB transient write conflict during concurrent transactions
  if (err?.code === 112 || err?.hasErrorLabel?.("TransientTransactionError")) {
    return res.status(409).json({
      error: {
        code: "WRITE_CONFLICT",
        message: "Concurrent update conflict. Please retry.",
      },
    });
  }

  // Multer file upload errors
  if (err?.code === "LIMIT_FILE_SIZE") {
    return res.status(400).json({
      error: {
        code: "FILE_TOO_LARGE",
        message: "Prescription file must be 5 MB or smaller.",
      },
    });
  }

  // Invalid JSON body
  if (err?.type === "entity.parse.failed") {
    return res.status(400).json({
      error: {
        code: "INVALID_JSON",
        message: "Request body contains invalid JSON.",
      },
    });
  }

  console.error("[backend error]", err);
  return res.status(500).json({
    error: {
      code: "INTERNAL_ERROR",
      message: "An unexpected server error occurred.",
    },
  });
}
