import dns from "node:dns";
import mongoose from "mongoose";
import { env } from "./env.js";

let connectionPromise = null;

export async function connectDB(
  uri = env.MONGO_URI,
  dbName = env.MONGO_DB_NAME
) {
  if (!uri) {
    throw new Error("MONGO_URI environment variable is required.");
  }

  mongoose.set("strictQuery", true);

  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  if (!connectionPromise) {
    const options = {
      serverSelectionTimeoutMS: 12000,
      ...(dbName ? { dbName } : {})
    };

    connectionPromise = mongoose.connect(uri, options)
      .catch(async (err) => {
        if (
          uri.startsWith("mongodb+srv://") &&
          err?.code === "ECONNREFUSED"
        ) {
          dns.setServers(["8.8.8.8", "1.1.1.1"]);
          return mongoose.connect(uri, options);
        }

        throw err;
      })
      .catch((err) => {
        connectionPromise = null;
        throw err;
      });
  }

  await connectionPromise;
  return mongoose.connection;
}

export async function disconnectDB() {
  connectionPromise = null;

  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}
