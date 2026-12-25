import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { db } from "./db";
import { supabaseServer } from "./supabase";

/** The signed-in owner, or null. The identity is confirmed with the auth server, not just read from the cookie. */
export const currentOwner = cache(async (): Promise<{ id: string; email: string } | null> => {
  const { data } = await (await supabaseServer()).auth.getUser();
  if (!data.user) return null;
  const [u] = await db()<{ id: string; email: string }[]>`select id, email from users where id = ${data.user.id} and role = 'owner'`;
  return u ?? null;
});

/** Every page, action and download calls this. The proxy redirect is a convenience, not the guard. */
export async function requireOwner() {
  return (await currentOwner()) ?? redirect("/login");
}
