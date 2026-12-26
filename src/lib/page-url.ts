/** The address sent to analytics. Invite links and query strings can let someone in, so they are left out. */
export function publicUrl(url: string): string {
  const { origin, pathname } = new URL(url);
  return origin + (pathname.startsWith("/join/") ? "/join/invite" : pathname);
}
