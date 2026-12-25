/** Where to go after sign-in. Only invite links are allowed, so it can't send people elsewhere. */
export function nextPath(value: unknown): string {
  return typeof value === "string" && /^\/join\/[\w-]+$/.test(value) ? value : "/";
}
