import { readFile, writeFile } from "node:fs/promises";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { env, requireEnv } from "./env";

const BUCKET = "agency";
let client: SupabaseClient | undefined;
function admin(): SupabaseClient {
  return (client ??= createClient(env("SUPABASE_URL") ?? requireEnv("NEXT_PUBLIC_SUPABASE_URL"), requireEnv("SUPABASE_SECRET_KEY"), { auth: { persistSession: false, autoRefreshToken: false } }));
}
function check<T>(r: { data: T; error: { message: string } | null }, what: string): NonNullable<T> {
  if (r.error || r.data === null) throw new Error(`Storage could not ${what}: ${r.error?.message ?? "no data"}`);
  return r.data as NonNullable<T>;
}

/** Creates the private bucket on first use. */
export async function ensureBucket() {
  const { data } = await admin().storage.getBucket(BUCKET);
  if (!data) {
    const { error } = await admin().storage.createBucket(BUCKET, { public: false });
    if (error && !/exist/i.test(error.message)) throw new Error(`Storage could not create its bucket: ${error.message}`);
  }
}

/** Uploads and confirms that the stored object has the full size, so a record is never made for a missing file. */
export async function putFile(key: string, file: string | Buffer, contentType: string) {
  const body = typeof file === "string" ? await readFile(file) : file;
  check(await admin().storage.from(BUCKET).upload(key, body, { contentType, upsert: true }), "save the file");
  const info = check(await admin().storage.from(BUCKET).info(key), "confirm the saved file");
  if (info.size !== undefined && info.size !== body.length) throw new Error(`Storage saved ${info.size} of ${body.length} bytes.`);
}
export async function getFile(key: string, to: string) {
  const blob = check(await admin().storage.from(BUCKET).download(key), "read the file");
  await writeFile(to, Buffer.from(await blob.arrayBuffer()));
}
export async function removeFiles(keys: string[]) {
  if (keys.length) check(await admin().storage.from(BUCKET).remove(keys), "delete files");
}

/** Browser-usable link. Internal and public addresses can differ when everything runs in Docker. */
function publicUrl(signed: string): string {
  const inside = env("SUPABASE_URL"), outside = env("NEXT_PUBLIC_SUPABASE_URL");
  return inside && outside ? signed.replace(inside, outside) : signed;
}
/** Links are reused for part of their life, so a page that refreshes does not make the browser fetch every file again. */
const links = new Map<string, { url: string; until: number }>();
const reuse = (key: string) => { const l = links.get(key); return l && l.until > Date.now() ? l.url : undefined; };
function remember(key: string, url: string, seconds: number) {
  if (links.size > 2000) for (const [k, l] of links) if (l.until <= Date.now()) links.delete(k);
  links.set(key, { url, until: Date.now() + (seconds * 1000) / 2 });
  return url;
}

export async function signedUrl(key: string, opts: { seconds?: number; downloadAs?: string } = {}): Promise<string> {
  const seconds = opts.seconds ?? 3600, id = opts.downloadAs ? null : `${key}|${seconds}`, known = id && reuse(id);
  if (known) return known;
  const d = check(await admin().storage.from(BUCKET).createSignedUrl(key, seconds, opts.downloadAs ? { download: opts.downloadAs } : undefined), "create a link");
  return id ? remember(id, publicUrl(d.signedUrl), seconds) : publicUrl(d.signedUrl);
}
export async function signedUrls(keys: string[]): Promise<Map<string, string>> {
  const need = keys.filter((k) => !reuse(`${k}|3600`));
  if (need.length) {
    for (const x of check(await admin().storage.from(BUCKET).createSignedUrls(need, 3600), "create links")) if (x.signedUrl && x.path) remember(`${x.path}|3600`, publicUrl(x.signedUrl), 3600);
  }
  return new Map(keys.flatMap((k) => { const u = reuse(`${k}|3600`); return u ? [[k, u] as const] : []; }));
}
