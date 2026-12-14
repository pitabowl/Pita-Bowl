"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { ANALYTICS_ANY_HOST, ANALYTICS_HOSTS, GA4_ID, META_PIXEL_ID } from "@/config/analytics";
import { adsTrackingAllowed, newEventId, sendServerEvent, track } from "@/lib/track";

/**
 * Loads Google Analytics 4 and the Meta Pixel, sends page views, and listens
 * for the clicks that matter to the restaurant (order, call, directions…).
 *
 * Rendered once in the root layout. Renders nothing.
 */

/** True on the live site only, so preview builds and localhost stay out of the data. */
function onTrackedHost(): boolean {
  return ANALYTICS_ANY_HOST || ANALYTICS_HOSTS.includes(window.location.hostname);
}

function loadScript(src: string) {
  const s = document.createElement("script");
  s.async = true;
  s.src = src;
  document.head.appendChild(s);
}

function initGa4() {
  if (!GA4_ID || window.gtag) return;
  const adsOk = adsTrackingAllowed();
  window.dataLayer = window.dataLayer || [];
  window.gtag = function gtag() {
    // gtag.js expects the raw `arguments` object, not an array.
    // eslint-disable-next-line prefer-rest-params
    window.dataLayer!.push(arguments);
  };
  // Consent Mode: analytics on; advertising signals follow the visitor's choice.
  window.gtag("consent", "default", {
    analytics_storage: "granted",
    ad_storage: adsOk ? "granted" : "denied",
    ad_user_data: adsOk ? "granted" : "denied",
    ad_personalization: adsOk ? "granted" : "denied",
  });
  window.gtag("js", new Date());
  // GA4 sends page views itself, including on client-side navigation.
  window.gtag("config", GA4_ID);
  loadScript(`https://www.googletagmanager.com/gtag/js?id=${GA4_ID}`);
}

function initMetaPixel() {
  if (!META_PIXEL_ID || window.fbq || !adsTrackingAllowed()) return;
  // Standard Meta Pixel bootstrap: queue calls until fbevents.js arrives.
  type Fbq = ((...args: unknown[]) => void) & {
    callMethod?: (...args: unknown[]) => void;
    queue: unknown[];
    push: unknown;
    loaded: boolean;
    version: string;
    disablePushState?: boolean;
  };
  const fbq = function (...args: unknown[]) {
    if (fbq.callMethod) fbq.callMethod(...args);
    else fbq.queue.push(args);
  } as Fbq;
  fbq.push = fbq;
  fbq.loaded = true;
  fbq.version = "2.0";
  fbq.queue = [];
  // We send page views ourselves (with an event ID shared with the server copy).
  fbq.disablePushState = true;
  window.fbq = fbq;
  window._fbq = fbq;
  loadScript("https://connect.facebook.net/en_US/fbevents.js");
  window.fbq("init", META_PIXEL_ID);
}

function trackPageView(pathname: string) {
  // GA4 records page views on its own; Meta needs them sent explicitly.
  if (META_PIXEL_ID && adsTrackingAllowed()) {
    const pageViewId = newEventId();
    window.fbq?.("track", "PageView", {}, { eventID: pageViewId });
    sendServerEvent("PageView", pageViewId);
  }

  // Menu and dish pages count as "viewed content".
  if (pathname === "/menu" || pathname.startsWith("/menu/")) {
    const slug = pathname === "/menu" ? "menu" : pathname.slice("/menu/".length);
    if (slug !== "tv") {
      track({
        ga: pathname === "/menu" ? undefined : { name: "view_menu_item", params: { dish: slug } },
        meta: META_PIXEL_ID
          ? { name: "ViewContent", params: { content_name: slug, content_category: "menu" } }
          : undefined,
      });
    }
  }
}

const DELIVERY_APPS: Record<string, string> = {
  "ubereats.com": "uber_eats",
  "doordash.com": "doordash",
  "grubhub.com": "grubhub",
};

function handleLinkClick(event: MouseEvent) {
  const target = event.target as Element | null;
  const link = target?.closest?.("a[href]") as HTMLAnchorElement | null;
  if (!link) return;
  const href = link.getAttribute("href") ?? "";
  const page = window.location.pathname;
  const location = link.dataset.location ?? "content";

  if (href.startsWith("tel:")) {
    track({
      ga: { name: "phone_call_click", params: { page_path: page } },
      meta: { name: "Contact", params: { contact_method: "phone" } },
    });
    return;
  }
  if (href.startsWith("mailto:")) {
    track({
      ga: { name: "email_click", params: { page_path: page } },
      meta: { name: "Contact", params: { contact_method: "email" } },
    });
    return;
  }

  let url: URL;
  try {
    url = new URL(href, window.location.href);
  } catch {
    return;
  }
  const host = url.hostname.replace(/^www\./, "");

  if (host === "order.toasttab.com" || host === "toasttab.com") {
    if (url.pathname.includes("/egiftcards")) {
      track({
        ga: { name: "gift_card_click", params: { page_path: page } },
        meta: { name: "GiftCardClick", custom: true },
      });
    } else {
      track({
        ga: { name: "order_click", params: { cta_location: location, page_path: page } },
        meta: { name: "InitiateCheckout", params: { content_name: "online_order", cta_location: location } },
      });
    }
    return;
  }

  const isMaps =
    host === "maps.app.goo.gl" ||
    host === "maps.apple.com" ||
    host === "maps.google.com" ||
    ((host === "google.com" || host === "goo.gl") && url.pathname.startsWith("/maps"));
  if (isMaps) {
    track({
      ga: { name: "get_directions_click", params: { page_path: page } },
      meta: { name: "FindLocation" },
    });
    return;
  }

  const deliveryApp = Object.keys(DELIVERY_APPS).find((d) => host === d || host.endsWith(`.${d}`));
  if (deliveryApp) {
    track({
      ga: { name: "delivery_app_click", params: { app: DELIVERY_APPS[deliveryApp], page_path: page } },
      meta: { name: "DeliveryAppClick", custom: true, params: { app: DELIVERY_APPS[deliveryApp] } },
    });
  }
}

export function Analytics() {
  const pathname = usePathname();
  // The in-store TV menu is our own screen, not a visitor: keep it out of the numbers.
  const isInternalScreen = pathname.startsWith("/menu/tv");

  useEffect(() => {
    if (isInternalScreen || !onTrackedHost()) return;
    // Both initialisers are safe to call more than once.
    initGa4();
    initMetaPixel();
    document.addEventListener("click", handleLinkClick, { capture: true });
    return () => document.removeEventListener("click", handleLinkClick, { capture: true });
  }, [isInternalScreen]);

  // Runs on first load and on every client-side navigation.
  useEffect(() => {
    if (isInternalScreen || !onTrackedHost()) return;
    trackPageView(pathname);
  }, [pathname, isInternalScreen]);

  return null;
}
