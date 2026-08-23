// lib/store.js
//
// Storage abstraction. Vercel KV (the old product) has been discontinued —
// Vercel now offers Redis storage via Upstash through the Vercel Marketplace.
// Once you connect a Redis integration to this project, Vercel sets either
// KV_REST_API_URL/KV_REST_API_TOKEN or UPSTASH_REDIS_REST_URL/
// UPSTASH_REDIS_REST_TOKEN (naming depends on the exact integration) — this
// file checks for both so it works either way.
//
// Before that's connected (e.g. while running locally with `npm run dev`),
// it falls back to a local JSON file under .data/ so you can test everything
// on your own machine first.

import fs from "fs";
import path from "path";

const DATA_DIR = path.join(process.cwd(), ".data");
const fileFor = (key) => path.join(DATA_DIR, `${key.replace(/[^a-zA-Z0-9_-]/g, "_")}.json`);

const REDIS_URL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const REDIS_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const hasRedis = Boolean(REDIS_URL && REDIS_TOKEN);

let redisClient = null;
async function getRedis() {
  if (!redisClient) {
    const { Redis } = await import("@upstash/redis");
    redisClient = new Redis({ url: REDIS_URL, token: REDIS_TOKEN });
  }
  return redisClient;
}

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}

export async function getValue(key, fallback) {
  if (hasRedis) {
    const redis = await getRedis();
    const val = await redis.get(key);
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
  if (hasRedis) {
    const redis = await getRedis();
    await redis.set(key, value);
    return true;
  }
  ensureDataDir();
  fs.writeFileSync(fileFor(key), JSON.stringify(value, null, 2));
  return true;
}

