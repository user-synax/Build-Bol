import mongoose, { Schema } from "mongoose";
import { connectDB } from "./db";

// Daily quota MongoDB mein track hota hai — serverless instances ke beech bhi chalta hai.
// In-memory minute-limit (ratelimit.ts) pehli lakeer hai, ye doosri (credits ki hifazat).

const usageSchema = new Schema(
  {
    key: { type: String, required: true, unique: true, index: true },
    count: { type: Number, default: 0 },
  },
  { timestamps: true }
);

const UsageModel =
  mongoose.models.UsageCounter ?? mongoose.model("UsageCounter", usageSchema);

function todayIST() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
}

async function increment(key: string): Promise<number> {
  const doc = await UsageModel.findOneAndUpdate(
    { key },
    { $inc: { count: 1 } },
    { upsert: true, returnDocument: "after" }
  ).lean();
  return doc?.count ?? 1;
}

async function rollback(keys: string[]) {
  await UsageModel.updateMany({ key: { $in: keys } }, { $inc: { count: -1 } });
}

// Returns true agar request allowed hai. DB down ho to allow kar deta hai
// (minute-limit phir bhi kaam karega) taaki demo Mongo glitch se na ruke.
export async function withinDailyBudget(
  route: string,
  ip: string,
  perIpLimit: number,
  globalLimit: number
): Promise<boolean> {
  try {
    await connectDB();
    const date = todayIST();
    const ipKey = `ip:${route}:${ip}:${date}`;
    const globalKey = `global:${route}:${date}`;

    if ((await increment(ipKey)) > perIpLimit) {
      await rollback([ipKey]);
      return false;
    }
    if ((await increment(globalKey)) > globalLimit) {
      await rollback([ipKey, globalKey]);
      return false;
    }
    return true;
  } catch {
    return true;
  }
}

// Route-wise daily limits — ek hi jagah define, routes aur usage API dono yahi use karte hain.
export const DAILY_LIMITS = {
  commits: { perIp: 60, global: 500 },
  transcribe: { perIp: 30, global: 300 },
  generate: { perIp: 20, global: 150 },
  voice: { perIp: 60, global: 600 },
} as const;

export type DailyRoute = keyof typeof DAILY_LIMITS;

// Ek IP ka aaj ka istemal (user ko uska apna quota dikhane ke liye)
export async function getIpUsage(ip: string): Promise<Record<string, number>> {
  await connectDB();
  const date = todayIST();
  const routes = Object.keys(DAILY_LIMITS);
  const docs = await UsageModel.find({
    key: { $in: routes.map((r) => `ip:${r}:${ip}:${date}`) },
  }).lean();
  const out: Record<string, number> = {};
  for (const d of docs) {
    const route = d.key.split(":")[1];
    if (route) out[route] = d.count;
  }
  return out;
}

// Health endpoint ke liye: aaj ke global counts (sirf route naam + number, koi IP nahi)
export async function getGlobalUsage(): Promise<Record<string, number>> {
  await connectDB();
  const date = todayIST();
  const docs = await UsageModel.find({ key: new RegExp(`^global:[^:]+:${date}$`) }).lean();
  const out: Record<string, number> = {};
  for (const d of docs) {
    const route = d.key.split(":")[1];
    if (route) out[route] = d.count;
  }
  return out;
}
