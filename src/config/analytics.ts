/**
 * Analytics configuration — single source of truth for tracking IDs.
 *
 * The GA4 measurement ID and the Meta Pixel (dataset) ID are public values:
 * they appear in every visitor's page source, so they are safe to keep here.
 * Leave one empty to switch that tool off.
 *
 * The Meta Conversions API access token is a SECRET. It is never stored in the
 * repo; the server reads it from the META_CAPI_ACCESS_TOKEN environment
 * variable (set in AWS Amplify, see amplify.yml and .env.example).
 */

/**
 * Google Analytics 4 measurement ID for the "Pita Bowl website" web stream
 * (GA account "Pita Bowl", property "Pita Bowl - thepitabowl.com").
 * NEXT_PUBLIC_GA4_ID overrides it, e.g. to point a preview build elsewhere.
 */
export const GA4_ID = process.env.NEXT_PUBLIC_GA4_ID ?? "G-NVGJ8VV6VF";

/**
 * Meta Pixel / dataset ID for the "Pita Bowl" dataset in Meta Events Manager
 * (business portfolio "thepitabowl"). Set NEXT_PUBLIC_META_PIXEL_ID to an
 * empty string to switch everything Meta-related off.
 */
export const META_PIXEL_ID = process.env.NEXT_PUBLIC_META_PIXEL_ID ?? "4742237319433695";

/**
 * Server-side copies of Meta events.
 *
 * The dataset is connected to "Conversions API with Meta" in Events Manager,
 * so Meta already receives a server-side copy of every pixel event and nothing
 * else is needed. Our own relay (/api/track) is a second, optional route: set
 * NEXT_PUBLIC_META_SERVER_RELAY=true together with META_CAPI_ACCESS_TOKEN to
 * use it (for example to add hashed form details from the server).
 */
export const META_SERVER_RELAY = process.env.NEXT_PUBLIC_META_SERVER_RELAY === "true";

/**
 * Hostnames that count as the real site. Tracking stays off everywhere else
 * (Vercel/Amplify preview builds, localhost) so test traffic never reaches the
 * reports. Set NEXT_PUBLIC_ANALYTICS_ANY_HOST=true to test on another host.
 */
export const ANALYTICS_HOSTS = ["www.thepitabowl.com", "thepitabowl.com"];
export const ANALYTICS_ANY_HOST = process.env.NEXT_PUBLIC_ANALYTICS_ANY_HOST === "true";

/** Graph API version used for server-side events. */
export const META_GRAPH_VERSION = process.env.META_GRAPH_VERSION ?? "v26.0";

/** First-party cookie set when a visitor opts out of advertising tracking. */
export const ADS_OPT_OUT_COOKIE = "pb_ads_optout";

/**
 * Meta events the server endpoint will forward. Anything else is dropped,
 * so the endpoint can't be used to send arbitrary events to our dataset.
 */
export const META_SERVER_EVENTS = [
  "PageView",
  "ViewContent",
  "InitiateCheckout",
  "Lead",
  "Contact",
  "FindLocation",
  "GiftCardClick",
  "DeliveryAppClick",
] as const;

export type MetaServerEvent = (typeof META_SERVER_EVENTS)[number];
