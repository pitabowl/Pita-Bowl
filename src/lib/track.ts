/**
 * Client-side tracking helper.
 *
 * One call fans an event out to:
 *  - Google Analytics 4 (gtag)
 *  - the Meta Pixel in the browser
 *  - optionally, our own /api/track endpoint, which forwards the same event to
 *    Meta's Conversions API (see META_SERVER_RELAY). Browser and server copies
 *    share an event ID so Meta counts them once.
 *
 * Advertising tracking (Meta) is skipped when the visitor's browser sends a
 * Global Privacy Control signal or they opted out on the privacy page.
 */
import {
  ADS_OPT_OUT_COOKIE,
  META_PIXEL_ID,
  META_SERVER_RELAY,
  type MetaServerEvent,
} from "@/config/analytics";

type Params = Record<string, string | number | boolean | undefined>;

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
    fbq?: ((...args: unknown[]) => void) & { disablePushState?: boolean };
    _fbq?: unknown;
  }
  interface Navigator {
    globalPrivacyControl?: boolean;
  }
}

export interface TrackOptions {
  /** Google Analytics 4 event. */
  ga?: { name: string; params?: Params };
  /** Meta event. `custom` sends it as a custom event instead of a standard one. */
  meta?: { name: MetaServerEvent; custom?: boolean; params?: Params };
  /**
   * Contact details the visitor typed into one of our forms. They are sent only
   * to our own server, which hashes them before passing them to Meta.
   */
  user?: { email?: string; phone?: string };
}

function hasCookie(name: string): boolean {
  return document.cookie.split("; ").some((c) => c.startsWith(`${name}=`));
}

/** False when the visitor has signalled they don't want advertising tracking. */
export function adsTrackingAllowed(): boolean {
  if (typeof window === "undefined") return false;
  if (navigator.globalPrivacyControl === true) return false;
  return !hasCookie(ADS_OPT_OUT_COOKIE);
}

export function newEventId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

/** Forward an event to our server, which relays it to Meta's Conversions API. */
export function sendServerEvent(
  name: MetaServerEvent,
  eventId: string,
  params?: Params,
  user?: TrackOptions["user"]
): void {
  // Off by default: Meta's own server-side connection already covers this.
  if (!META_SERVER_RELAY) return;
  try {
    void fetch("/api/track", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      keepalive: true,
      body: JSON.stringify({
        event_name: name,
        event_id: eventId,
        url: window.location.href,
        params,
        user,
      }),
    }).catch(() => {});
  } catch {
    // Tracking must never break the page.
  }
}

export function track({ ga, meta, user }: TrackOptions): void {
  if (typeof window === "undefined") return;
  try {
    if (ga) window.gtag?.("event", ga.name, ga.params ?? {});
    // No Meta dataset configured yet: skip the pixel and the server copy.
    if (meta && META_PIXEL_ID && adsTrackingAllowed()) {
      const eventId = newEventId();
      window.fbq?.(meta.custom ? "trackCustom" : "track", meta.name, meta.params ?? {}, {
        eventID: eventId,
      });
      sendServerEvent(meta.name, eventId, meta.params, user);
    }
  } catch {
    // Tracking must never break the page.
  }
}
