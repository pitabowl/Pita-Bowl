#!/usr/bin/env node
// Sends Toast orders to Meta as purchases, so Meta can tell which ad viewers
// later bought something (online pickup or at the counter).
//
//   node scripts/toast-meta-sync/sync.mjs --dir toast-export --dates "20261218 20261219" [--dry-run]
//
// Reads Toast's nightly export files (OrderDetails.csv, CheckDetails.csv,
// PaymentDetails.csv) from <dir>/<YYYYMMDD>/ (or straight from <dir>), builds one
// hashed Purchase event per order and posts them to the Conversions API.
// Prints counts only: no names, emails, phones or hashes reach the logs.
//
// Environment:
//   META_CAPI_TOKEN      Conversions API access token (required unless --dry-run)
//   META_DATASET_ID      Dataset (pixel) ID, default 4742237319433695
//   META_GRAPH_VERSION   Graph API version, default v26.0
//   META_SYNC_SUPPRESS   Do-not-share list: emails, phones or SHA-256 hashes
//   META_LDU             "true" to send Meta's Limited Data Use flag (California)
//   TOAST_TIMEZONE       Restaurant time zone, default America/Los_Angeles

import { existsSync } from "node:fs";
import { appendFile, readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { parseCsv } from "./lib/csv.mjs";
import { sendToMeta } from "./lib/meta.mjs";
import { DEFAULT_TZ } from "./lib/time.mjs";
import { buildEvents, parseSuppress } from "./lib/transform.mjs";

const FILES = { orders: "OrderDetails.csv", checks: "CheckDetails.csv", payments: "PaymentDetails.csv" };

function parseArgs(argv) {
  const out = { dir: "toast-export", dates: "", dryRun: false, testEventCode: "", includeDeliveryApps: false, maxAgeDays: 62 };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => argv[++i] ?? "";
    if (a === "--dir") out.dir = next();
    else if (a === "--dates") out.dates = next();
    else if (a === "--dry-run") out.dryRun = true;
    else if (a === "--test-event-code") out.testEventCode = next();
    else if (a === "--include-delivery-apps") out.includeDeliveryApps = true;
    else if (a === "--max-age-days") out.maxAgeDays = Number(next());
    else if (a === "--help" || a === "-h") out.help = true;
    else throw new Error(`Unknown argument: ${a}`);
  }
  return out;
}

async function readIfExists(file) {
  return existsSync(file) ? parseCsv(await readFile(file, "utf8")) : null;
}

async function loadExports(dir, dates) {
  const folders = [];
  if (dates.length) {
    for (const d of dates) folders.push({ label: d, dir: path.join(dir, d) });
  } else if (existsSync(path.join(dir, FILES.orders))) {
    folders.push({ label: path.basename(dir), dir });
  } else if (existsSync(dir)) {
    for (const name of (await readdir(dir)).sort()) {
      if (/^\d{8}$/.test(name)) folders.push({ label: name, dir: path.join(dir, name) });
    }
  }

  const merged = { orders: [], checks: [], payments: [] };
  const found = [];
  const headers = {};
  for (const f of folders) {
    const files = {};
    for (const [key, file] of Object.entries(FILES)) files[key] = await readIfExists(path.join(f.dir, file));
    if (!files.orders) {
      found.push(`${f.label}: no ${FILES.orders}`);
      continue;
    }
    found.push(
      `${f.label}: ${files.orders.length} orders, ${files.checks?.length ?? "no"} checks, ${files.payments?.length ?? "no"} payments`,
    );
    for (const key of Object.keys(FILES)) {
      if (!files[key]) continue;
      merged[key].push(...files[key]);
      if (files[key].length) headers[FILES[key]] = Object.keys(files[key][0]);
    }
  }
  return { merged, found, headers, folders: folders.length };
}

// Dry-run sample: shows which match keys are present, never the hashes
// themselves (workflow logs on a public repository are public).
function redact(event) {
  const user = Object.fromEntries(Object.entries(event.user_data).map(([k, v]) => [k, v.map(() => "<sha256>")]));
  return { ...event, user_data: user };
}

async function summary(lines) {
  const text = lines.join("\n");
  console.log(text);
  if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, `${text}\n`);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log("Usage: sync.mjs --dir <folder> [--dates \"YYYYMMDD ...\"] [--dry-run] [--test-event-code CODE] [--include-delivery-apps]");
    return;
  }

  const dates = args.dates.split(/[\s,]+/).filter(Boolean);
  const { merged, found, headers, folders } = await loadExports(args.dir, dates);
  if (!folders || !merged.orders.length && found.every((f) => f.includes("no "))) {
    await summary([`### Toast → Meta`, `No Toast export files found in ${args.dir} (${found.join("; ") || "empty"}).`]);
    process.exitCode = 2;
    return;
  }

  const { events, stats } = buildEvents(merged, {
    tz: process.env.TOAST_TIMEZONE || DEFAULT_TZ,
    suppress: parseSuppress(process.env.META_SYNC_SUPPRESS),
    includeMarketplace: args.includeDeliveryApps,
    ldu: process.env.META_LDU === "true",
    maxAgeDays: args.maxAgeDays,
  });

  const s = stats.skipped;
  const lines = [
    `### Toast → Meta purchases${args.dryRun ? " (dry run, nothing sent)" : ""}`,
    ...found.map((f) => `- ${f}`),
    `- Orders read: ${stats.orders}`,
    `- Purchases to send: ${stats.events} (in store ${stats.in_store}, online pickup ${stats.online}; with email ${stats.with_email}, with phone ${stats.with_phone})`,
    `- Skipped: no email or phone ${s.no_email_or_phone}, delivery apps ${s.delivery_app}, voided ${s.voided}, refunded ${s.refunded}, $0 ${s.zero_value}, do-not-share ${s.do_not_share}, outside Meta's 62-day window ${s.out_of_window}, no time ${s.no_time}, duplicate ${s.duplicate}`,
  ];

  if (args.dryRun) {
    lines.push("", "Columns seen (names only):");
    for (const [file, cols] of Object.entries(headers)) lines.push(`- ${file}: ${cols.join(", ")}`);
    await summary(lines);
    if (events.length) console.log("Sample event (hashed details hidden):", JSON.stringify(redact(events[0]), null, 2));
    return;
  }

  if (!events.length) {
    await summary([...lines, "- Nothing to send."]);
    return;
  }

  const result = await sendToMeta(events, {
    token: process.env.META_CAPI_TOKEN,
    datasetId: process.env.META_DATASET_ID || "4742237319433695",
    graphVersion: process.env.META_GRAPH_VERSION || "v26.0",
    testEventCode: args.testEventCode || undefined,
  });
  await summary([
    ...lines,
    `- Meta accepted ${result.received} of ${events.length} events in ${result.batches} batch(es)${args.testEventCode ? " (test events code set)" : ""}.`,
  ]);
  if (result.received < events.length) process.exitCode = 1;
}

main().catch(async (err) => {
  await summary([`### Toast → Meta`, `Failed: ${String(err?.message ?? err)}`]);
  process.exitCode = 1;
});
