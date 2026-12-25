import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { requireEnv } from "./env";

export async function supabaseServer() {
  const jar = await cookies();
  return createServerClient(requireEnv("NEXT_PUBLIC_SUPABASE_URL"), requireEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"), {
    cookies: {
      getAll: () => jar.getAll(),
      setAll: (list) => { try { for (const c of list) jar.set(c.name, c.value, c.options); } catch { /* read-only while rendering; the proxy refreshes the session */ } },
    },
  });
}
