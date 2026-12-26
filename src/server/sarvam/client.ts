import "server-only";

/** A failure talking to Sarvam. `message` is safe to show to the user. */
export class SarvamError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

function baseUrl(): string {
  // The override exists only for the local mock used in development.
  const override = process.env.SARVAM_BASE_URL;
  return override && process.env.NODE_ENV !== "production" ? override : "https://api.sarvam.ai";
}

function describe(status: number): string {
  switch (status) {
    case 401:
    case 403:
      return "The Sarvam API key was not accepted. Check SARVAM_API_KEY.";
    case 402:
      return "The Sarvam account is out of credits.";
    case 429:
      return "Too many requests right now. Wait a few seconds and try again.";
    case 400:
    case 413:
    case 422:
      return "Sarvam could not read that request.";
    default:
      return "Sarvam is not responding right now. Try again in a moment.";
  }
}

const RETRYABLE = new Set([429, 500, 502, 503, 504]);
const MAX_ATTEMPTS = 3;

/** `body` is a function because a request body can only be sent once. */
export async function sarvamFetch(
  path: string,
  init: () => { method?: "GET"; body?: BodyInit; headers?: Record<string, string> },
  options: { timeoutMs?: number } = {},
): Promise<Response> {
  const key = process.env.SARVAM_API_KEY;
  if (!key) {
    throw new SarvamError("Voice and chat need a Sarvam API key. Add SARVAM_API_KEY to .env.local.", 503);
  }

  for (let attempt = 1; ; attempt++) {
    const { method, body, headers } = init();
    let response: Response;
    try {
      response = await fetch(baseUrl() + path, {
        method: method ?? "POST",
        headers: { "api-subscription-key": key, ...headers },
        body,
        signal: AbortSignal.timeout(options.timeoutMs ?? 45_000),
      });
    } catch {
      throw new SarvamError(describe(0), 502);
    }
    if (response.ok) return response;

    await response.body?.cancel();
    if (!RETRYABLE.has(response.status) || attempt === MAX_ATTEMPTS) {
      // Only the status is logged. Request bodies hold people's finances.
      console.error(`sarvam ${path} failed with ${response.status}`);
      throw new SarvamError(describe(response.status), response.status);
    }
    const retryAfter = Number(response.headers.get("retry-after"));
    const wait = retryAfter > 0 ? Math.min(retryAfter * 1000, 5000) : 400 * 2 ** (attempt - 1);
    await new Promise((resolve) => setTimeout(resolve, wait + Math.random() * 200));
  }
}
