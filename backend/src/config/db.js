import dns from "node:dns";
import mongoose from "mongoose";
import { env } from "./env.js";

export async function connectDB(uri = env.MONGO_URI, dbName = env.MONGO_DB_NAME) {
  if (!uri) {
    throw new Error("MONGO_URI environment variable is required to connect to MongoDB.");
  }
  mongoose.set("strictQuery", true);

  const options = {
    serverSelectionTimeoutMS: 12000,
    ...(dbName ? { dbName } : {}),
  };

  try {
    await mongoose.connect(uri, options);
  } catch (err) {
    // Fallback for local Windows/ISP DNS resolvers that refuse mongodb+srv SRV queries.
    if (uri.startsWith("mongodb+srv://") && err?.code === "ECONNREFUSED") {
      dns.setServers(["8.8.8.8", "1.1.1.1"]);
      await mongoose.connect(uri, options);
    } else {
      throw err;
    }
  }
  return mongoose.connection;
}

export async function disconnectDB() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}
