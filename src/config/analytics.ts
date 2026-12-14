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
