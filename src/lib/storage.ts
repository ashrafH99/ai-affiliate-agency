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
export async function signedUrl(key: string, opts: { seconds?: number; downloadAs?: string } = {}): Promise<string> {
  const d = check(await admin().storage.from(BUCKET).createSignedUrl(key, opts.seconds ?? 3600, opts.downloadAs ? { download: opts.downloadAs } : undefined), "create a link");
  return publicUrl(d.signedUrl);
}
export async function signedUrls(keys: string[]): Promise<Map<string, string>> {
  if (!keys.length) return new Map();
  const list = check(await admin().storage.from(BUCKET).createSignedUrls(keys, 3600), "create links");
  return new Map(list.flatMap((x) => (x.signedUrl && x.path ? [[x.path, publicUrl(x.signedUrl)] as const] : [])));
}
