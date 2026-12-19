// Date handling for Toast exports. Toast writes local restaurant time without a
// time zone, in a few formats depending on the file ("12/18/26 1:23 PM",
// "2026-12-18 13:23:45", ...). Everything is converted to Unix seconds here.

export const DEFAULT_TZ = "America/Los_Angeles";

function tzOffsetMs(utcMs, tz) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(utcMs));
  const get = (type) => Number(parts.find((p) => p.type === type).value);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return asUtc - utcMs;
}

/** Wall-clock time in `tz` to Unix seconds. */
export function zonedToEpoch(y, mo, d, h, mi, s, tz = DEFAULT_TZ) {
  const wall = Date.UTC(y, mo - 1, d, h, mi, s);
  let guess = wall;
  for (let i = 0; i < 3; i++) guess = wall - tzOffsetMs(guess, tz);
  return Math.floor(guess / 1000);
}

/**
 * Parses a Toast export date (optionally with a separate time column) as local
 * restaurant time. Returns Unix seconds, or null when it can't be read.
 * @param {string} date
 * @param {string} [time]
 * @param {string} [tz]
 */
export function parseToastDate(date, time = "", tz = DEFAULT_TZ) {
  const s = `${date ?? ""} ${time ?? ""}`.trim();
  if (!s) return null;

  if (/\d{4}-\d{2}-\d{2}T.*(Z|[+-]\d{2}:?\d{2})$/.test(s)) {
    const t = Date.parse(s.replace(/([+-]\d{2})(\d{2})$/, "$1:$2"));
    return Number.isNaN(t) ? null : Math.floor(t / 1000);
  }

  let y, mo, d, h = 0, mi = 0, se = 0, ampm;
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?)?/);
  if (m) {
    [, y, mo, d, h = 0, mi = 0, se = 0] = m;
  } else {
    m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})(?:[ ,]+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AaPp]\.?[Mm]\.?)?)?/);
    if (!m) return null;
    [, mo, d, y, h = 0, mi = 0, se = 0, ampm] = m;
    if (String(y).length === 2) y = 2000 + Number(y);
  }
  y = Number(y);
  mo = Number(mo);
  d = Number(d);
  h = Number(h);
  mi = Number(mi);
  se = Number(se);
  if (ampm) {
    const pm = /p/i.test(ampm);
    if (h === 12) h = pm ? 12 : 0;
    else if (pm) h += 12;
  }
  if (!(mo >= 1 && mo <= 12 && d >= 1 && d <= 31 && h <= 23 && mi <= 59 && se <= 59)) return null;
  return zonedToEpoch(y, mo, d, h, mi, se, tz);
}

/** The business date before `now`, in `tz`, as YYYYMMDD. */
export function yesterdayYmd(tz = DEFAULT_TZ, now = new Date()) {
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" });
  const [y, m, d] = fmt.format(now).split("-").map(Number);
  const prev = new Date(Date.UTC(y, m - 1, d) - 86400000);
  return prev.toISOString().slice(0, 10).replace(/-/g, "");
}
