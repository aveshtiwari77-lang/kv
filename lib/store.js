// lib/store.js
//
// Storage abstraction. Once you connect the "Vercel KV" storage integration
// to this project in your Vercel dashboard, Vercel automatically sets the
// KV_REST_API_URL / KV_REST_API_TOKEN environment variables and this file
// switches to using it — no code changes needed.
//
// Before that's connected (e.g. while running locally with `npm run dev`),
// it falls back to a local JSON file under .data/ so you can test everything
// on your own machine first.

import fs from "fs";
import path from "path";

const DATA_DIR = path.join(process.cwd(), ".data");
const fileFor = (key) => path.join(DATA_DIR, `${key.replace(/[^a-zA-Z0-9_-]/g, "_")}.json`);

const hasKV = Boolean(process.env.KV_REST_API_URL && process.env.KV_REST_API_TOKEN);

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}

export async function getValue(key, fallback) {
  if (hasKV) {
    const { kv } = await import("@vercel/kv");
    const val = await kv.get(key);
    return val ?? fallback;
  }
  ensureDataDir();
  const file = fileFor(key);
  if (!fs.existsSync(file)) return fallback;
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return fallback;
  }
}

export async function setValue(key, value) {
  if (hasKV) {
    const { kv } = await import("@vercel/kv");
    await kv.set(key, value);
    return true;
  }
  ensureDataDir();
  fs.writeFileSync(fileFor(key), JSON.stringify(value, null, 2));
  return true;
}
