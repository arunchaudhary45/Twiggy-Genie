import { Db, MongoClient } from "mongodb";

const globalForMongo = globalThis as typeof globalThis & {
  __twiggyMongoClient?: Promise<MongoClient>;
};

export function getMongoUri(): string {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error("MONGODB_URI is not set. Add it to .env.local.");
  }
  return uri;
}

export function getMongoDbName(): string {
  return process.env.MONGODB_DB || "twiggy_genie";
}

export async function getMongoClient(): Promise<MongoClient> {
  if (!globalForMongo.__twiggyMongoClient) {
    const client = new MongoClient(getMongoUri(), {
      maxPoolSize: 10,
    });
    globalForMongo.__twiggyMongoClient = client.connect();
  }
  return globalForMongo.__twiggyMongoClient;
}

export async function getDb(): Promise<Db> {
  const client = await getMongoClient();
  return client.db(getMongoDbName());
}

export async function ensureIndexes(db: Db): Promise<void> {
  await Promise.all([
    db.collection("restaurants").createIndex({ id: 1 }, { unique: true }),
    db.collection("restaurants").createIndex({ city: 1, isPureVeg: 1, rating: -1 }),
    db.collection("dishes").createIndex({ id: 1 }, { unique: true }),
    db.collection("dishes").createIndex({ restaurantId: 1 }),
    db.collection("users").createIndex({ id: 1 }, { unique: true }),
    db.collection("users").createIndex({ email: 1 }, { unique: true }),
    db.collection("carts").createIndex({ userId: 1 }, { unique: true }),
    db.collection("confirmations").createIndex({ id: 1 }, { unique: true }),
    db.collection("confirmations").createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    db.collection("orders").createIndex({ id: 1 }, { unique: true }),
    db.collection("orders").createIndex({ userId: 1, placedAt: -1 }),
  ]);
}
