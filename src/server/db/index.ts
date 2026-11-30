import type { DataStore } from "./store";
import { LocalDataStore } from "./local";
import { FirestoreDataStore } from "./firestore";

export type { DataStore } from "./store";
export * from "./models";

const globalForDb = globalThis as unknown as { __swipeMarketsDb?: DataStore };

export function resolveDbBackend(): "firestore" | "local" {
  const configured = process.env.DB_BACKEND?.toLowerCase();
  if (configured === "firestore") return "firestore";
  if (configured === "local") return "local";
  if (
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim() ||
    process.env.FIREBASE_PROJECT_ID?.trim() ||
    process.env.FIRESTORE_EMULATOR_HOST?.trim()
  ) {
    return "firestore";
  }
  return "local";
}

export function getDb(): DataStore {
  if (!globalForDb.__swipeMarketsDb) {
    const backend = resolveDbBackend();
    globalForDb.__swipeMarketsDb =
      backend === "firestore" ? new FirestoreDataStore() : new LocalDataStore();
  }
  return globalForDb.__swipeMarketsDb;
}

export function setDbForTest(store: DataStore | undefined): void {
  globalForDb.__swipeMarketsDb = store;
}
