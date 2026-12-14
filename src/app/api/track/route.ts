import { createHash } from "crypto";
import { NextResponse } from "next/server";
import {
  ADS_OPT_OUT_COOKIE,
  META_GRAPH_VERSION,
  META_PIXEL_ID,
  META_SERVER_EVENTS,
  type MetaServerEvent,
} from "@/config/analytics";
import { SITE_URL } from "@/config/links";

/**
 * Relays website events to Meta's Conversions API (the server-side partner of
 * the Meta Pixel). The browser sends the same event with the same event_id, so
 * Meta de-duplicates them and keeps whichever copy arrives.
 *
 * Does nothing unless META_CAPI_ACCESS_TOKEN is set on the server.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_CONTENT = () => new NextResponse(null, { status: 204 });

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function readCookie(header: string | null, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return decodeURIComponent(rest.join("="));
  }
  return undefined;
}

/** Meta wants phone numbers as digits with country code, e.g. 18582109524. */
function normalizePhone(raw: string): string | undefined {
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 10) return `1${digits}`;
  if (digits.length >= 11 && digits.length <= 15) return digits;
  return undefined;
}

function cleanParams(input: unknown): Record<string, string | number | boolean> | undefined {
  if (!input || typeof input !== "object") return undefined;
  const out: Record<string, string | number | boolean> = {};
  for (const [key, value] of Object.entries(input as Record<string, unknown>).slice(0, 12)) {
    if (typeof value === "string") out[key.slice(0, 40)] = value.slice(0, 200);
    else if (typeof value === "number" || typeof value === "boolean") out[key.slice(0, 40)] = value;
  }
  return Object.keys(out).length ? out : undefined;
}

export async function POST(request: Request) {
  const token = process.env.META_CAPI_ACCESS_TOKEN;
  if (!token || !META_PIXEL_ID) return NO_CONTENT();

  // Respect opt-outs on the server too.
  const cookieHeader = request.headers.get("cookie");
  if (request.headers.get("sec-gpc") === "1" || readCookie(cookieHeader, ADS_OPT_OUT_COOKIE)) {
    return NO_CONTENT();
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const eventName = body.event_name as MetaServerEvent;
  const eventId = typeof body.event_id === "string" ? body.event_id.slice(0, 64) : "";
  const url = typeof body.url === "string" ? body.url.slice(0, 1000) : "";
  if (!META_SERVER_EVENTS.includes(eventName) || !eventId) {
    return NextResponse.json({ error: "Unknown event" }, { status: 400 });
  }

  // Only accept events that happened on our own pages.
  let sourceUrl: URL;
  try {
    sourceUrl = new URL(url);
  } catch {
    return NextResponse.json({ error: "Invalid url" }, { status: 400 });
  }
  const siteHost = new URL(SITE_URL).hostname.replace(/^www\./, "");
  const sourceHost = sourceUrl.hostname.replace(/^www\./, "");
  const isLocal = sourceHost === "localhost" || sourceHost === "127.0.0.1";
  if (sourceHost !== siteHost && !sourceHost.endsWith(".amplifyapp.com") && !isLocal) {
    return NO_CONTENT();
  }

  const userData: Record<string, unknown> = {};
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const userAgent = request.headers.get("user-agent");
  if (ip) userData.client_ip_address = ip;
  if (userAgent) userData.client_user_agent = userAgent;

  // Meta's own first-party cookies: browser ID and (when the visit came from an ad) click ID.
  const fbp = readCookie(cookieHeader, "_fbp");
  let fbc = readCookie(cookieHeader, "_fbc");
  const fbclid = sourceUrl.searchParams.get("fbclid");
  if (!fbc && fbclid) fbc = `fb.1.${Date.now()}.${fbclid}`;
  if (fbp) userData.fbp = fbp;
  if (fbc) userData.fbc = fbc;

  // Contact details from our forms are hashed here and never stored.
  const user = (body.user ?? {}) as { email?: unknown; phone?: unknown };
  if (typeof user.email === "string" && user.email.includes("@")) {
    userData.em = [sha256(user.email.trim().toLowerCase())];
  }
  if (typeof user.phone === "string") {
    const phone = normalizePhone(user.phone);
    if (phone) userData.ph = [sha256(phone)];
  }

  const payload: Record<string, unknown> = {
    data: [
      {
        event_name: eventName,
        event_time: Math.floor(Date.now() / 1000),
        event_id: eventId,
        event_source_url: url,
        action_source: "website",
        user_data: userData,
        ...(cleanParams(body.params) && { custom_data: cleanParams(body.params) }),
      },
    ],
    ...(process.env.META_CAPI_TEST_EVENT_CODE && {
      test_event_code: process.env.META_CAPI_TEST_EVENT_CODE,
    }),
    // Sent in the body (not the URL) so the token never lands in request logs.
    access_token: token,
  };

  try {
    const res = await fetch(
      `https://graph.facebook.com/${META_GRAPH_VERSION}/${META_PIXEL_ID}/events`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }
    );
    if (!res.ok) {
      console.error("[Meta CAPI]", res.status, (await res.text()).slice(0, 500));
    }
  } catch (e) {
    console.error("[Meta CAPI]", e);
  }

  return NO_CONTENT();
}
