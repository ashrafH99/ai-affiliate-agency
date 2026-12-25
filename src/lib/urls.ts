import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

export function parseTikTokUrl(raw: string): URL | null {
  try {
    const u = new URL(raw.trim());
    const ok = u.protocol === "https:" && (u.hostname === "tiktok.com" || u.hostname.endsWith(".tiktok.com")) && !u.port && !u.username;
    return ok ? u : null;
  } catch { return null; }
}

function isPrivate(ip: string): boolean {
  if (isIP(ip) === 6) {
    const v4 = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i)?.[1];
    return v4 ? isPrivate(v4) : !/^[23]/.test(ip); // only global unicast is public
  }
  const [a, b] = ip.split(".").map(Number) as [number, number];
  return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
}

/** Downloads a public https file with a size cap, refusing internal addresses at every redirect. */
export async function fetchPublic(raw: string, maxBytes: number): Promise<{ body: Buffer; type: string }> {
  let url = new URL(raw);
  for (let hop = 0; hop < 5; hop++) {
    if (url.protocol !== "https:") throw new Error("Only https addresses can be downloaded.");
    // Behind an outbound proxy, DNS is the proxy's job and local lookups may fail; literal addresses are still refused.
    const host = url.hostname.replace(/^\[|\]$/g, ""); // IPv6 literals arrive in brackets
    const ips = isIP(host) ? [host] : (await lookup(host, { all: true }).catch(() => [])).map((r) => r.address);
    if (host === "localhost" || ips.some(isPrivate)) throw new Error("That address is not public.");
    const res = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(60_000) });
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      url = new URL(res.headers.get("location")!, url);
      continue;
    }
    if (!res.ok || !res.body) throw new Error(`The address answered ${res.status}.`);
    const chunks: Uint8Array[] = [];
    let size = 0;
    for await (const c of res.body as unknown as AsyncIterable<Uint8Array>) {
      if ((size += c.length) > maxBytes) throw new Error(`The file is larger than ${Math.round(maxBytes / 1e6)} MB.`);
      chunks.push(c);
    }
    return { body: Buffer.concat(chunks), type: res.headers.get("content-type")?.split(";")[0] ?? "" };
  }
  throw new Error("Too many redirects.");
}
