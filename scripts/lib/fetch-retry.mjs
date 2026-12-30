const RETRYABLE_HTTP_STATUSES = new Set([408, 425, 429, 500, 502, 503, 504]);

/**
 * Fetch a public GIS endpoint with bounded exponential backoff.
 * Network failures and transient HTTP statuses are retried; permanent HTTP
 * errors are returned to the caller so it can report the original status.
 * Each attempt receives a fresh AbortSignal because timeout signals are one-shot.
 */
export async function fetchWithRetry(url, options = {}, {
  attempts = 4,
  timeoutMs = 45000,
  baseDelayMs = 1200,
  label = "public GIS request"
} = {}) {
  const maxAttempts = Math.max(1, Math.floor(Number(attempts) || 1));
  const delayBase = Math.max(0, Number(baseDelayMs) || 0);
  let lastError = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const response = await fetch(url, {
        ...options,
        signal: AbortSignal.timeout(timeoutMs)
      });
      if (response.ok || !RETRYABLE_HTTP_STATUSES.has(response.status)) {
        return response;
      }
      lastError = new Error("HTTP " + response.status);
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));
    }

    if (attempt >= maxAttempts) {
      throw new Error(
        label + " failed after " + maxAttempts + " attempts: " +
        (lastError?.message || "unknown network error"),
        { cause: lastError || undefined }
      );
    }

    const delay = delayBase * (2 ** (attempt - 1));
    console.warn("[GIS retry] " + label + " attempt " + attempt + "/" +
      maxAttempts + " failed: " + (lastError?.message || "unknown error") +
      "; retrying in " + delay + "ms.");
    if (delay > 0) await new Promise((resolve) => setTimeout(resolve, delay));
  }

  throw new Error(label + " failed without a response.");
}
