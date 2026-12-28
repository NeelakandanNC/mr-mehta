import "server-only";
import { lookup } from "node:dns";
import { BlockList, isIP, type LookupFunction } from "node:net";
import { Agent, fetch as undiciFetch } from "undici";
import { InputError } from "@/server/transactions";

const blocked = new BlockList();
for (const [address, prefix] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16],
  ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16],
  ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
] as const) blocked.addSubnet(address, prefix, "ipv4");
// Inside the public range, but these can carry a private IPv4 address.
blocked.addSubnet("2001::", 23, "ipv6");
blocked.addSubnet("2001:db8::", 32, "ipv6");
blocked.addSubnet("2002::", 16, "ipv6");
const publicV6 = new BlockList();
publicV6.addSubnet("2000::", 3, "ipv6");

/** Only addresses on the public internet, so a connection can't be pointed inside our own network. */
export function isPublicAddress(address: string): boolean {
  switch (isIP(address)) {
    case 4:
      return !blocked.check(address, "ipv4");
    case 6:
      return publicV6.check(address, "ipv6") && !blocked.check(address, "ipv6");
    default:
      return false;
  }
}

/** For the tests and the sample broker on a developer's own machine. */
const localAllowed = () => process.env.NODE_ENV !== "production" && process.env.MCP_ALLOW_LOCAL === "true";

/** Checks an address before anything is sent to it. */
export function checkUrl(input: string): URL {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    throw new InputError("Paste the app's full address, starting with https://");
  }
  if (localAllowed() && ["localhost", "127.0.0.1"].includes(url.hostname)) return url;
  if (url.protocol !== "https:") throw new InputError("The address must start with https://");
  if (url.username || url.password) throw new InputError("Leave the name and password out of the address.");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (url.port || (isIP(host) && !isPublicAddress(host))) {
    throw new InputError("Only apps on the public internet can be connected.");
  }
  url.hash = "";
  return url;
}

/** Checked at the moment of connecting, so a name can't change its address after the check. */
const publicLookup: LookupFunction = (hostname, options, callback) => {
  lookup(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) return callback(error, "", 0);
    if (!localAllowed() && addresses.some((a) => !isPublicAddress(a.address))) {
      return callback(Object.assign(new Error("private address"), { code: "EPRIVATE" }), "", 0);
    }
    if (options.all) return callback(null, addresses);
    callback(null, addresses[0].address, addresses[0].family);
  });
};

const agent = new Agent({ connect: { lookup: publicLookup, timeout: 8_000 }, maxResponseSize: 3_000_000 });
const TIMEOUT_MS = 25_000;

/** Every request to a connected app or its sign-in server goes through here. */
export async function safeFetch(input: string | URL, init: RequestInit = {}): Promise<Response> {
  const url = checkUrl(String(input));
  const signals = [AbortSignal.timeout(TIMEOUT_MS), ...(init.signal ? [init.signal] : [])];
  // undici's own fetch: Node's built-in one does not take another version's agent.
  const response = await undiciFetch(url, {
    ...(init as object),
    redirect: init.redirect === "error" ? "error" : "manual",
    signal: AbortSignal.any(signals),
    dispatcher: agent,
  });
  return response as unknown as Response;
}
