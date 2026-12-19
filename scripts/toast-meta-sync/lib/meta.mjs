// Posts events to a Meta dataset through the Conversions API.
// Batches, retries transient failures, and never logs event contents.

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * @param {object[]} events
 * @param {{token: string, datasetId: string, graphVersion?: string, testEventCode?: string,
 *          retryDelayMs?: number, batchSize?: number, retries?: number, fetchImpl?: typeof fetch}} opts
 * @returns {Promise<{received: number, batches: number}>}
 */
export async function sendToMeta(events, opts) {
  const { token, datasetId, graphVersion = "v26.0", testEventCode, batchSize = 500, retries = 3, retryDelayMs = 1000 } = opts;
  const fetchImpl = opts.fetchImpl ?? fetch;
  if (!token) throw new Error("META_CAPI_TOKEN is not set");
  if (!datasetId) throw new Error("META_DATASET_ID is not set");

  const url = `https://graph.facebook.com/${graphVersion}/${datasetId}/events`;
  let received = 0;
  let batches = 0;

  for (let i = 0; i < events.length; i += batchSize) {
    const body = {
      data: events.slice(i, i + batchSize),
      access_token: token,
      ...(testEventCode ? { test_event_code: testEventCode } : {}),
    };
    batches++;

    for (let attempt = 1; ; attempt++) {
      let res;
      let json = {};
      try {
        res = await fetchImpl(url, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        });
        json = await res.json().catch(() => ({}));
      } catch (err) {
        if (attempt <= retries) {
          await sleep(retryDelayMs * 2 ** attempt);
          continue;
        }
        throw new Error(`Could not reach Meta: ${String(err?.message ?? err).slice(0, 200)}`);
      }

      if (res.ok) {
        received += Number(json.events_received ?? 0);
        break;
      }

      const e = json.error ?? {};
      const transient = res.status >= 500 || res.status === 429 || e.is_transient === true;
      if (transient && attempt <= retries) {
        await sleep(retryDelayMs * 2 ** attempt);
        continue;
      }
      const detail = [e.type, e.code, e.error_subcode, e.error_user_title, e.message].filter(Boolean).join(" | ");
      throw new Error(`Meta rejected batch ${batches} (HTTP ${res.status}): ${detail.slice(0, 400)}`);
    }
  }

  return { received, batches };
}
