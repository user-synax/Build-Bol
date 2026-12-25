import mongoose, { Schema } from "mongoose";
import { connectDB } from "./db";

export interface JourneyEntry {
  id: string; // `${repo}-${date}` — dedup/upsert key
  repo: string;
  date: string;
  totals: { commits: number; filesChanged: number; additions: number; deletions: number };
  commits: { message: string; additions: number; deletions: number }[];
  transcript: string;
  xPost: string;
}

const journeySchema = new Schema(
  {
    key: { type: String, required: true, unique: true, index: true },
    repo: { type: String, required: true },
    date: { type: String, required: true },
    totals: {
      commits: { type: Number, required: true },
      filesChanged: { type: Number, required: true },
      additions: { type: Number, required: true },
      deletions: { type: Number, required: true },
    },
    commits: [
      {
        message: { type: String, required: true },
        additions: { type: Number, default: 0 },
        deletions: { type: Number, default: 0 },
        _id: false,
      },
    ],
    transcript: { type: String, default: "" },
    xPost: { type: String, default: "" },
  },
  { timestamps: true }
);

const JourneyModel =
  mongoose.models.JourneyEntry ?? mongoose.model("JourneyEntry", journeySchema);

type Doc = mongoose.InferSchemaType<typeof journeySchema>;

function toClient(d: Doc): JourneyEntry {
  return {
    id: d.key,
    repo: d.repo,
    date: d.date,
    totals: {
      commits: d.totals?.commits ?? 0,
      filesChanged: d.totals?.filesChanged ?? 0,
      additions: d.totals?.additions ?? 0,
      deletions: d.totals?.deletions ?? 0,
    },
    commits: d.commits.map((c) => ({
      message: c.message,
      additions: c.additions ?? 0,
      deletions: c.deletions ?? 0,
    })),
    transcript: d.transcript ?? "",
    xPost: d.xPost ?? "",
  };
}

export async function listEntries(): Promise<JourneyEntry[]> {
  await connectDB();
  const docs = await JourneyModel.find().sort({ date: 1 }).lean();
  return docs.map((d) => toClient(d as Doc));
}

export async function upsertEntry(entry: JourneyEntry): Promise<JourneyEntry[]> {
  await connectDB();
  const { id, ...rest } = entry;
  await JourneyModel.updateOne({ key: id }, { ...rest, key: id }, { upsert: true });
  return listEntries();
}

export async function deleteEntry(key: string): Promise<JourneyEntry[]> {
  await connectDB();
  await JourneyModel.deleteOne({ key });
  return listEntries();
}
