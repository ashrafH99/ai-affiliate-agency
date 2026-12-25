import { NextResponse } from "next/server";
import { z } from "zod";
import { currentOwner } from "@/lib/auth";
import { db } from "@/lib/db";
import { signedUrl } from "@/lib/storage";

/** Sends the owner to a short-lived download link and records that the video was downloaded. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await currentOwner())) return NextResponse.json({ error: "Sign in first" }, { status: 401 });
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const [v] = await db()<{ title: string; storage_path: string | null; file_deleted_at: Date | null; production_status: string }[]>`select title, storage_path, file_deleted_at, production_status from videos where id = ${id.data}`;
  if (v?.production_status !== "completed" || !v.storage_path || v.file_deleted_at) return NextResponse.json({ error: "There is no video file to download" }, { status: 404 });
  const name = `${v.title.normalize("NFKD").replace(/[^\w\s-]/g, "").trim().replace(/\s+/g, "-").slice(0, 60) || "video"}-${id.data.slice(0, 6)}.mp4`;
  const url = await signedUrl(v.storage_path, { seconds: 300, downloadAs: name });
  await db()`update videos set downloaded_at = coalesce(downloaded_at, now()) where id = ${id.data}`;
  return NextResponse.redirect(url, { status: 302, headers: { "cache-control": "no-store" } });
}
