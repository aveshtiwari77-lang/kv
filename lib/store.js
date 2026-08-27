// lib/store.js
//
// Storage abstraction. Vercel KV (the old product) has been discontinued —
// Vercel now offers Redis storage via Upstash through the Vercel Marketplace.
// Once you connect a Redis integration to this project, Vercel sets either
// KV_REST_API_URL/KV_REST_API_TOKEN or UPSTASH_REDIS_REST_URL/
// UPSTASH_REDIS_REST_TOKEN (naming depends on the exact integration) — this
// file checks for both so it works either way.
//
// Before that's connected, it falls back to a temp-directory JSON file so
// the app doesn't crash — but on Vercel that storage does NOT persist
// between requests, so leads will appear to vanish until Redis is connected.
// This fallback exists only so the site loads instead of showing a 500 error
// while you're setting storage up; it is not a substitute for connecting
// real Redis storage.

import fs from "fs";
import path from "path";
import os from "os";

const DATA_DIR = path.join(os.tmpdir(), "nesta-dashboard-data");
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

export async function getValue(key, fallback) {
  if (hasRedis) {
    const redis = await getRedis();
    const val = await redis.get(key);
    return val ?? fallback;
  }
  // No Redis connected yet — read from the temp fallback if possible,
  // but never let a filesystem issue crash the request.
  try {
    const file = fileFor(key);
    if (!fs.existsSync(file)) return fallback;
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (e) {
    console.warn("Storage fallback read failed (Redis not connected yet):", e.message);
    return fallback;
  }
}

export async function setValue(key, value) {
  if (hasRedis) {
    const redis = await getRedis();
    await redis.set(key, value);
    return true;
  }
  // No Redis connected yet — best-effort write to the temp fallback.
  // On Vercel this won't persist reliably between requests; connect Redis
  // in the Storage tab for real, durable storage.
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(fileFor(key), JSON.stringify(value, null, 2));
    return true;
  } catch (e) {
    console.warn("Storage fallback write failed (Redis not connected yet):", e.message);
    return false;
  }
}


