import { expect, it } from "vitest";
import { publicUrl } from "@/lib/page-url";

it.each([
  ["https://x.app/join/s3cret-token", "https://x.app/join/invite"],
  ["https://x.app/login?next=%2Fjoin%2Fs3cret-token", "https://x.app/login"],
  ["https://x.app/auth/callback?code=s3cret#t", "https://x.app/auth/callback"],
  ["https://x.app/", "https://x.app/"],
])("keeps secrets out of analytics: %s", (url, sent) => expect(publicUrl(url)).toBe(sent));
