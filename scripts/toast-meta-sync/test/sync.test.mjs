// Tests for the Toast -> Meta purchase sync. All data in fixtures/ is made up.
//   node --test scripts/toast-meta-sync/test/sync.test.mjs

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { columnReader, parseCsv } from "../lib/csv.mjs";
import { sendToMeta } from "../lib/meta.mjs";
import { parseToastDate, yesterdayYmd } from "../lib/time.mjs";
import {
  buildEvents,
  hashIdentifier,
  money,
  normEmail,
  normName,
  normPhone,
  parseSuppress,
  sha256,
  splitName,
} from "../lib/transform.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const fixtures = path.join(here, "fixtures");
const day = path.join(fixtures, "20261218");
const load = (f) => parseCsv(readFileSync(path.join(day, f), "utf8"));
const files = () => ({
  orders: load("OrderDetails.csv"),
  checks: load("CheckDetails.csv"),
  payments: load("PaymentDetails.csv"),
});
const NOW = Date.UTC(2026, 11, 19, 14, 15); // the morning after the fixture day
const at = (y, mo, d, h, mi, s = 0) => Date.UTC(y, mo - 1, d, h, mi, s) / 1000;

// Every raw contact detail and name in the fixtures. None may ever appear in
// what is sent to Meta or printed to the log.
const RAW_PII = [
  "pat.lee@example.com",
  "Pat.Lee@Example.com",
  "jordan.rivera@example.com",
  "relay123@doordash.com",
  "void.guest@example.com",
  "comp.guest@example.com",
  "refund.guest@example.com",
  "555-0142",
  "5550142",
  "555.0199",
  "5550199",
  "Jordan",
  "Rivera",
  "Lee, Pat",
  "cust-42",
];

describe("csv", () => {
  it("handles a BOM, CRLF, quoted commas and escaped quotes", () => {
    const rows = parseCsv('\uFEFFA,B,C\r\n1,"x, y","say ""hi"""\r\n\r\n2,,last\n');
    assert.deepEqual(rows, [
      { A: "1", B: "x, y", C: 'say "hi"' },
      { A: "2", B: "", C: "last" },
    ]);
  });

  it("reads columns regardless of case, spacing or plural", () => {
    const rows = [{ "Dining Options": "Take Out", "ORDER ID": "7" }];
    const col = columnReader(rows);
    assert.equal(col(rows[0], "Dining Option", "Dining Options"), "Take Out");
    assert.equal(col(rows[0], "Order Id"), "7");
    assert.equal(col(rows[0], "Missing"), "");
  });

  it("parses the fixture files", () => {
    const { orders, checks, payments } = files();
    assert.equal(orders.length, 8);
    assert.equal(checks.length, 8);
    assert.equal(payments.length, 8);
    assert.equal(orders[0]["Order Id"], "9001");
    assert.equal(checks[0].Customer, "Lee, Pat");
    assert.equal(checks[0]["Item Description"], 'Bowl "no onions", Fries');
  });
});

describe("time", () => {
  it("reads Toast's local times as Pacific time", () => {
    assert.equal(parseToastDate("12/18/26 12:06 PM"), at(2026, 12, 18, 20, 6));
    assert.equal(parseToastDate("12/18/26 12:30 AM"), at(2026, 12, 18, 8, 30));
    assert.equal(parseToastDate("2026-12-18 13:23:45"), at(2026, 12, 18, 21, 23, 45));
    assert.equal(parseToastDate("7/4/2026 9:00 AM"), at(2026, 7, 4, 16, 0)); // daylight time
    assert.equal(parseToastDate("12/18/26", "5:40 PM"), at(2026, 12, 19, 1, 40));
    assert.equal(parseToastDate("2026-12-18T13:00:00-0800"), at(2026, 12, 18, 21, 0));
    assert.equal(parseToastDate("not a date"), null);
    assert.equal(parseToastDate(""), null);
  });

  it("works out yesterday's business date in Pacific time", () => {
    assert.equal(yesterdayYmd("America/Los_Angeles", new Date("2026-12-19T14:15:00Z")), "20261218");
    assert.equal(yesterdayYmd("America/Los_Angeles", new Date("2026-12-19T07:00:00Z")), "20261217");
    assert.equal(yesterdayYmd("America/Los_Angeles", new Date("2027-01-01T15:00:00Z")), "20261231");
  });
});

describe("normalizing and hashing", () => {
  it("normalizes emails and drops delivery-app relay addresses", () => {
    assert.equal(normEmail(" Pat.Lee@Example.com "), "pat.lee@example.com");
    assert.equal(normEmail("relay123@doordash.com"), "");
    assert.equal(normEmail("x@orders.ubereats.com"), "");
    assert.equal(normEmail("not an email"), "");
    assert.equal(normEmail(""), "");
  });

  it("normalizes phone numbers to digits with country code", () => {
    assert.equal(normPhone("(858) 555-0142"), "18585550142");
    assert.equal(normPhone("+1 858.555.0142"), "18585550142");
    assert.equal(normPhone("+44 7700 900123"), "447700900123");
    assert.equal(normPhone("555-0142"), "");
    assert.equal(normPhone("000-000-0000"), "");
    assert.equal(normPhone("(111) 222-3333"), "");
  });

  it("normalizes names", () => {
    assert.equal(normName("José"), "jose");
    assert.equal(normName("O'Brien-Smith"), "obriensmith");
    assert.deepEqual(splitName("Lee, Pat"), { fn: "pat", ln: "lee" });
    assert.deepEqual(splitName("Jordan A. Rivera"), { fn: "jordan", ln: "rivera" });
    assert.deepEqual(splitName("Cher"), { fn: "cher", ln: "" });
    assert.deepEqual(splitName(""), { fn: "", ln: "" });
  });

  it("reads money", () => {
    assert.equal(money("$1,234.50"), 1234.5);
    assert.equal(money("(3.00)"), -3);
    assert.equal(money("-2.5"), -2.5);
    assert.ok(Number.isNaN(money("")));
  });

  it("hashes with SHA-256 the way Meta expects", () => {
    assert.equal(sha256("us"), "79adb2a2fce5c6ba215fe5f27f532d4e7edbac4b6a5e09e1ef3a08084a904621");
    assert.equal(hashIdentifier("Pat.Lee@Example.com"), sha256("pat.lee@example.com"));
    assert.equal(hashIdentifier("(858) 555-0199"), sha256("18585550199"));
    assert.equal(hashIdentifier(sha256("x").toUpperCase()), sha256("x"));
    assert.equal(hashIdentifier("nonsense"), "");
  });
});

describe("building purchase events", () => {
  const { events, stats } = buildEvents(files(), { now: NOW });
  const byId = Object.fromEntries(events.map((e) => [e.custom_data.order_id, e]));

  it("sends only usable orders and says why the rest were skipped", () => {
    assert.deepEqual(Object.keys(byId).sort(), ["9001", "9002", "9008"]);
    assert.equal(stats.orders, 8);
    assert.equal(stats.events, 3);
    assert.equal(stats.in_store, 2);
    assert.equal(stats.online, 1);
    assert.equal(stats.with_email, 2);
    assert.equal(stats.with_phone, 2);
    assert.deepEqual(stats.skipped, {
      voided: 1,
      refunded: 1,
      zero_value: 1,
      delivery_app: 1,
      no_email_or_phone: 1,
      do_not_share: 0,
      out_of_window: 0,
      no_time: 0,
      duplicate: 0,
    });
  });

  it("builds an in-store purchase from a digital receipt email", () => {
    const e = byId["9001"];
    assert.equal(e.event_name, "Purchase");
    assert.equal(e.action_source, "physical_store");
    assert.equal(e.event_id, "toast_order_9001");
    assert.equal(e.event_time, at(2026, 12, 18, 20, 6));
    assert.deepEqual(e.custom_data, { currency: "USD", value: 24.5, order_id: "9001", order_channel: "in_store" });
    assert.deepEqual(e.user_data.em, [sha256("pat.lee@example.com")]);
    assert.deepEqual(e.user_data.fn, [sha256("pat")]);
    assert.deepEqual(e.user_data.ln, [sha256("lee")]);
    assert.equal(e.user_data.ph, undefined);
    assert.equal(e.user_data.country, undefined, "no country without a North American phone number");
  });

  it("builds an online pickup order with every match key, deduplicated", () => {
    const e = byId["9002"];
    assert.equal(e.custom_data.order_channel, "online");
    assert.equal(e.custom_data.value, 31);
    assert.deepEqual(e.user_data.em, [sha256("jordan.rivera@example.com")]);
    assert.deepEqual(e.user_data.ph, [sha256("18585550142")]);
    assert.deepEqual(e.user_data.fn, [sha256("jordan")]);
    assert.deepEqual(e.user_data.ln, [sha256("rivera")]);
    assert.deepEqual(e.user_data.external_id, [sha256("toast:cust-42")]);
    assert.deepEqual(e.user_data.country, [sha256("us")]);
  });

  it("matches on a phone number alone", () => {
    const e = byId["9008"];
    assert.deepEqual(e.user_data.ph, [sha256("18585550199")]);
    assert.equal(e.user_data.em, undefined);
  });

  it("never puts a raw email, phone, name or customer ID into an event", () => {
    const sent = JSON.stringify(events);
    for (const raw of RAW_PII) assert.ok(!sent.includes(raw), `leaked: ${raw}`);
    for (const e of events) {
      for (const values of Object.values(e.user_data)) {
        for (const v of values) assert.match(v, /^[a-f0-9]{64}$/);
      }
    }
  });

  it("honors the do-not-share list", () => {
    const suppress = parseSuppress("858.555.0199;  someone@else.example\n");
    const { events: ev, stats: st } = buildEvents(files(), { now: NOW, suppress });
    assert.equal(st.skipped.do_not_share, 1);
    assert.ok(!ev.some((e) => e.custom_data.order_id === "9008"));
  });

  it("never uses delivery-app relay emails, even when delivery apps are included", () => {
    const { stats: st } = buildEvents(files(), { now: NOW, includeMarketplace: true });
    assert.equal(st.skipped.delivery_app, 0);
    assert.equal(st.skipped.no_email_or_phone, 2);
    assert.equal(st.events, 3);
  });

  it("skips repeated orders when two days' files overlap", () => {
    const f = files();
    const { stats: st } = buildEvents(
      { orders: [...f.orders, ...f.orders], checks: f.checks, payments: f.payments },
      { now: NOW },
    );
    assert.equal(st.events, 3);
    assert.equal(st.skipped.duplicate, 8);
  });

  it("skips orders outside Meta's 62-day window", () => {
    const { stats: st } = buildEvents(files(), { now: Date.UTC(2027, 3, 1) });
    assert.equal(st.events, 0);
    assert.equal(st.skipped.out_of_window, 4);
  });

  it("can add Meta's Limited Data Use flag for California", () => {
    const { events: ev } = buildEvents(files(), { now: NOW, ldu: true });
    assert.deepEqual(ev[0].data_processing_options, ["LDU"]);
    assert.equal(ev[0].data_processing_options_country, 1);
    assert.equal(ev[0].data_processing_options_state, 1000);
  });
});

describe("sending to Meta", () => {
  const sample = [{ event_id: "a" }, { event_id: "b" }, { event_id: "c" }];
  const reply = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });

  it("posts in batches with the token in the body, not the URL", async () => {
    const calls = [];
    const fetchImpl = async (url, init) => {
      const body = JSON.parse(init.body);
      calls.push({ url, body });
      return reply(200, { events_received: body.data.length });
    };
    const result = await sendToMeta(sample, {
      token: "TEST",
      datasetId: "123",
      batchSize: 2,
      testEventCode: "TEST123",
      fetchImpl,
    });
    assert.deepEqual(result, { received: 3, batches: 2 });
    assert.equal(calls[0].url, "https://graph.facebook.com/v26.0/123/events");
    assert.equal(calls[0].body.access_token, "TEST");
    assert.equal(calls[0].body.test_event_code, "TEST123");
    assert.equal(calls[0].body.data.length, 2);
    assert.equal(calls[1].body.data.length, 1);
    assert.ok(!calls[0].url.includes("TEST"));
  });

  it("retries when Meta has a temporary problem", async () => {
    let n = 0;
    const fetchImpl = async () => (++n === 1 ? reply(503, {}) : reply(200, { events_received: 3 }));
    const result = await sendToMeta(sample, { token: "T", datasetId: "1", retryDelayMs: 1, fetchImpl });
    assert.equal(result.received, 3);
    assert.equal(n, 2);
  });

  it("stops with Meta's reason when it rejects the events", async () => {
    const fetchImpl = async () =>
      reply(400, { error: { type: "OAuthException", code: 100, message: "Invalid parameter" } });
    await assert.rejects(
      sendToMeta(sample, { token: "T", datasetId: "1", retryDelayMs: 1, fetchImpl }),
      /Meta rejected batch 1 \(HTTP 400\): OAuthException \| 100 \| Invalid parameter/,
    );
  });

  it("refuses to run without a token", async () => {
    await assert.rejects(sendToMeta(sample, { token: "", datasetId: "1" }), /META_CAPI_TOKEN is not set/);
  });
});

describe("command line", () => {
  const script = path.join(here, "..", "sync.mjs");
  const env = { ...process.env };
  delete env.META_CAPI_TOKEN;
  delete env.META_SYNC_SUPPRESS;
  delete env.GITHUB_STEP_SUMMARY;
  const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: "utf8", env });

  it("does a dry run that prints counts but no personal details", () => {
    const r = run("--dir", fixtures, "--dates", "20261218", "--dry-run", "--max-age-days", "36500");
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /Purchases to send: 3 \(in store 2, online pickup 1; with email 2, with phone 2\)/);
    assert.match(r.stdout, /delivery apps 1, voided 1, refunded 1, \$0 1/);
    assert.match(r.stdout, /"action_source": "physical_store"/);
    for (const raw of RAW_PII) assert.ok(!r.stdout.includes(raw) && !r.stderr.includes(raw), `leaked: ${raw}`);
    assert.doesNotMatch(r.stdout, /[a-f0-9]{64}/, "no hashes in the log either");
  });

  it("fails when the export files are missing", () => {
    const r = run("--dir", path.join(fixtures, "nope"), "--dates", "20261218");
    assert.equal(r.status, 2);
    assert.match(r.stdout, /No Toast export files found/);
  });

  it("fails safely without a Meta token", () => {
    const r = run("--dir", fixtures, "--dates", "20261218", "--max-age-days", "36500");
    assert.equal(r.status, 1);
    assert.match(r.stdout, /META_CAPI_TOKEN is not set/);
  });

  it("hashes do-not-share entries without storing the raw detail", () => {
    const r = spawnSync(process.execPath, [path.join(here, "..", "hash.mjs"), "(858) 555-0199"], { encoding: "utf8" });
    assert.equal(r.stdout.trim(), sha256("18585550199"));
  });
});
