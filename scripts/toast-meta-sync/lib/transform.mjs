// Turns Toast's nightly export files into Meta Conversions API "Purchase" events.
//
// One event per Toast order. Customer email and phone come from the order's
// checks (online orders, loyalty) and payments (digital receipts), and are
// normalized and SHA-256 hashed here, so raw contact details never leave the
// machine running the sync. Orders with no email or phone are skipped: Meta
// can't match them to anyone.
//
// Every event is sent as action_source "physical_store". Meta requires browser
// details (user agent, page URL) for "website" events, and Toast's files don't
// have them, so online pickup orders are reported like any other store sale.

import { createHash } from "node:crypto";
import { columnReader } from "./csv.mjs";
import { DEFAULT_TZ, parseToastDate } from "./time.mjs";

export const sha256 = (value) => createHash("sha256").update(String(value), "utf8").digest("hex");

const MARKETPLACE_EMAIL = /@(?:[a-z0-9-]+\.)*(?:doordash|uber|ubereats|grubhub|postmates|seamless|caviar)\.com$/;

/** Lowercased, trimmed email, or "" if it isn't usable for matching. */
export function normEmail(value) {
  const s = String(value ?? "").trim().toLowerCase();
  if (!/^[^@\s,;]+@[^@\s,;]+\.[a-z]{2,}$/.test(s)) return "";
  if (MARKETPLACE_EMAIL.test(s)) return "";
  return s;
}

/** Digits with country code (US numbers get a leading 1), or "" if unusable. */
export function normPhone(value) {
  let d = String(value ?? "").replace(/\D/g, "");
  if (d.length === 10) d = `1${d}`;
  if (d.length === 11 && d.startsWith("1")) {
    const national = d.slice(1);
    if (/^[01]/.test(national)) return ""; // US area codes never start with 0 or 1
    if (/^(\d)\1{9}$/.test(national)) return ""; // 5555555555 and friends
    return d;
  }
  return d.length >= 11 && d.length <= 15 && !d.startsWith("0") ? d : "";
}

/** Lowercase letters only, accents removed, as Meta expects for names. */
export function normName(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z]/g, "");
}

/** "Lee, Pat" or "Pat Lee" -> { fn: "pat", ln: "lee" }. */
export function splitName(value) {
  const s = String(value ?? "").trim();
  if (!s) return { fn: "", ln: "" };
  if (s.includes(",")) {
    const [last, rest = ""] = s.split(",", 2);
    return { fn: normName(rest.trim().split(/\s+/)[0]), ln: normName(last) };
  }
  const parts = s.split(/\s+/);
  return { fn: normName(parts[0]), ln: parts.length > 1 ? normName(parts[parts.length - 1]) : "" };
}

/** "$1,234.50" -> 1234.5, "(3.00)" -> -3, "" -> NaN */
export function money(value) {
  const s = String(value ?? "").trim();
  if (!s) return Number.NaN;
  const negative = /^\(.*\)$/.test(s) || s.startsWith("-");
  const n = Number(s.replace(/[^0-9.]/g, ""));
  return negative ? -n : n;
}

const truthy = (v) => /^(true|yes|y|1)$/i.test(String(v ?? "").trim());
const round2 = (n) => Math.round(n * 100) / 100;

const MARKETPLACE = /door\s*dash|uber\s*eats|\buber\b|grub\s*hub|postmates|caviar|seamless/i;
const ONLINE = /online|toast delivery|order\s*(?:and|&|-)\s*pay|\bweb/i;

/** "marketplace" (DoorDash, Uber Eats, Grubhub), "online" (Toast online ordering) or "in_store". */
export function channelOf(text) {
  if (MARKETPLACE.test(text)) return "marketplace";
  if (ONLINE.test(text)) return "online";
  return "in_store";
}

/**
 * Hash for the do-not-share list: accepts an email, a phone number or an
 * existing 64-character hash. Returns "" for anything else.
 */
export function hashIdentifier(value) {
  const s = String(value ?? "").trim();
  if (/^[a-f0-9]{64}$/i.test(s)) return s.toLowerCase();
  if (s.includes("@")) {
    const e = normEmail(s);
    return e ? sha256(e) : "";
  }
  const p = normPhone(s);
  return p ? sha256(p) : "";
}

/** Parses the META_SYNC_SUPPRESS secret (emails, phones or hashes; any separator). */
export function parseSuppress(text) {
  return new Set(
    String(text ?? "")
      .split(/[\s,;]+/)
      .map(hashIdentifier)
      .filter(Boolean),
  );
}

function groupBy(rows, key) {
  const map = new Map();
  for (const r of rows) {
    const k = key(r);
    if (!k) continue;
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(r);
  }
  return map;
}

/**
 * @param {{orders?: Record<string,string>[], checks?: Record<string,string>[], payments?: Record<string,string>[]}} files
 * @param {{tz?: string, now?: number, maxAgeDays?: number, suppress?: Set<string>, includeMarketplace?: boolean, ldu?: boolean}} [opts]
 */
export function buildEvents({ orders = [], checks = [], payments = [] }, opts = {}) {
  const tz = opts.tz ?? DEFAULT_TZ;
  const nowSec = Math.floor((opts.now ?? Date.now()) / 1000);
  const maxAgeSec = (opts.maxAgeDays ?? 62) * 86400;
  const suppress = opts.suppress ?? new Set();

  const O = columnReader(orders);
  const C = columnReader(checks);
  const P = columnReader(payments);

  const stats = {
    orders: 0,
    events: 0,
    in_store: 0,
    online: 0,
    with_email: 0,
    with_phone: 0,
    skipped: { voided: 0, refunded: 0, zero_value: 0, delivery_app: 0, no_email_or_phone: 0, do_not_share: 0, out_of_window: 0, no_time: 0, duplicate: 0 },
  };

  const checkById = new Map(checks.map((r) => [C(r, "Check Id", "Check ID"), r]).filter(([id]) => id));
  const checksByOrder = groupBy(checks, (r) => C(r, "Order Id", "Order ID"));
  const paysByOrder = groupBy(payments, (r) => P(r, "Order Id", "Order ID"));

  const paymentCancelled = (p) => {
    if (/VOID|DENIED|CANCEL/i.test(P(p, "Status")) || P(p, "Void Date")) return true;
    const amount = money(P(p, "Amount"));
    const refund = money(P(p, "Refund Amount"));
    if (refund > 0 && amount > 0 && refund >= amount) return true;
    return truthy(P(p, "Refunded")) && !(refund > 0);
  };

  const events = [];
  const seen = new Set();

  for (const o of orders) {
    const orderId = O(o, "Order Id", "Order ID");
    if (!orderId) continue;
    stats.orders++;
    if (seen.has(orderId)) {
      stats.skipped.duplicate++;
      continue;
    }
    seen.add(orderId);

    if (truthy(O(o, "Voided"))) {
      stats.skipped.voided++;
      continue;
    }

    const pays = paysByOrder.get(orderId) ?? [];
    const channel = channelOf(
      [
        O(o, "Order Source"),
        O(o, "Dining Options", "Dining Option"),
        ...pays.map((p) => P(p, "Dining Option", "Dining Options")),
      ].join(" "),
    );
    if (channel === "marketplace" && !opts.includeMarketplace) {
      stats.skipped.delivery_app++;
      continue;
    }

    let value = money(O(o, "Amount"));
    if (!(value >= 0)) {
      const total = money(O(o, "Total"));
      const extras = ["Tax", "Tip", "Gratuity"].map((c) => money(O(o, c))).filter((n) => n > 0);
      value = total - extras.reduce((a, b) => a + b, 0);
    }
    if (!(value > 0)) {
      stats.skipped.zero_value++;
      continue;
    }

    if (pays.length && pays.every(paymentCancelled)) {
      stats.skipped.refunded++;
      continue;
    }

    const eventTime =
      parseToastDate(O(o, "Closed"), "", tz) ??
      parseToastDate(O(o, "Paid"), "", tz) ??
      parseToastDate(O(o, "Opened"), "", tz) ??
      (pays.length ? parseToastDate(P(pays[0], "Paid Date"), "", tz) : null);
    if (!eventTime) {
      stats.skipped.no_time++;
      continue;
    }
    if (eventTime > nowSec + 300 || nowSec - eventTime > maxAgeSec) {
      stats.skipped.out_of_window++;
      continue;
    }

    const emails = new Set();
    const phones = new Set();
    const firstNames = new Set();
    const lastNames = new Set();
    const customerIds = new Set();
    const addEmail = (v) => {
      const e = normEmail(v);
      if (e) emails.add(e);
    };
    const addPhone = (v) => {
      const p = normPhone(v);
      if (p) phones.add(p);
    };

    const related = new Set(checksByOrder.get(orderId) ?? []);
    for (const p of pays) {
      addEmail(P(p, "Email"));
      addPhone(P(p, "Phone"));
      const check = checkById.get(P(p, "Check Id", "Check ID"));
      if (check) related.add(check);
    }
    for (const c of related) {
      addEmail(C(c, "Customer Email"));
      addPhone(C(c, "Customer Phone"));
      const { fn, ln } = splitName(C(c, "Customer", "Customer Name"));
      if (fn) firstNames.add(fn);
      if (ln) lastNames.add(ln);
      const customerId = C(c, "Customer Id", "Customer ID");
      if (customerId) customerIds.add(sha256(`toast:${customerId}`));
    }

    if (!emails.size && !phones.size) {
      stats.skipped.no_email_or_phone++;
      continue;
    }

    const em = [...emails].map(sha256);
    const ph = [...phones].map(sha256);
    if ([...em, ...ph].some((h) => suppress.has(h))) {
      stats.skipped.do_not_share++;
      continue;
    }

    const user_data = {};
    if (em.length) user_data.em = em;
    if (ph.length) user_data.ph = ph;
    if (firstNames.size) user_data.fn = [...firstNames].map(sha256);
    if (lastNames.size) user_data.ln = [...lastNames].map(sha256);
    if (customerIds.size) user_data.external_id = [...customerIds];
    // Country only when the guest's own phone number is North American, never
    // guessed from the restaurant's location.
    if (ph.length && [...phones].some((p) => p.length === 11 && p.startsWith("1"))) user_data.country = [sha256("us")];

    const event = {
      event_name: "Purchase",
      event_time: eventTime,
      event_id: `toast_order_${orderId}`,
      action_source: "physical_store",
      user_data,
      custom_data: {
        currency: "USD",
        value: round2(value),
        order_id: orderId,
        order_channel: channel,
      },
    };
    if (opts.ldu) {
      event.data_processing_options = ["LDU"];
      event.data_processing_options_country = 1;
      event.data_processing_options_state = 1000;
    }

    events.push(event);
    stats.events++;
    stats[channel === "online" ? "online" : "in_store"]++;
    if (em.length) stats.with_email++;
    if (ph.length) stats.with_phone++;
  }

  return { events, stats };
}
