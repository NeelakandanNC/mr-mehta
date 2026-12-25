/** Calls one of our routes and throws the server's own message on failure. */
export async function api<T = unknown>(url: string, method = "GET", body?: unknown): Promise<T> {
  const response = await fetch(url, {
    method,
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).catch(() => null);
  const result = await response?.json().catch(() => null);
  if (!response?.ok) throw new Error(result?.error ?? "That didn't go through. Try again.");
  return result;
}
