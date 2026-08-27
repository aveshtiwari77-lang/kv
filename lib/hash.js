// lib/hash.js
//
// Lightweight password hashing for Partner Admin accounts, using Node's
// built-in crypto module (no extra dependency). This is proportionate to
// what it protects — an internal team-visibility toggle, not payment or
// personal data — matching the same trust level as the existing admin
// passcode elsewhere in this app.

import crypto from "crypto";

export function hashPassword(password) {
  return crypto.createHash("sha256").update(String(password)).digest("hex");
}

export function verifyPassword(password, hash) {
  if (!hash) return false;
  return hashPassword(password) === hash;
}
