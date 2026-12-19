#!/usr/bin/env node
// Prints the hash for each email or phone number given, for the
// META_SYNC_SUPPRESS do-not-share list (so the raw contact detail never has to
// be stored anywhere).
//
//   node scripts/toast-meta-sync/hash.mjs someone@example.com "(858) 555-0123"
import { hashIdentifier } from "./lib/transform.mjs";

const inputs = process.argv.slice(2);
if (!inputs.length) {
  console.log("Usage: hash.mjs <email or phone> [...]");
  process.exit(1);
}
for (const value of inputs) console.log(hashIdentifier(value) || "(not a usable email or phone number)");
