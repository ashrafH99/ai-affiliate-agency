import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
import { closeDb, db } from "../src/lib/db";
import { requireEnv } from "../src/lib/env";

/** Creates (or re-links) the one account that may open the dashboard. There is no public sign-up. */
async function main() {
  const email = requireEnv("OWNER_EMAIL").toLowerCase(), password = requireEnv("OWNER_PASSWORD");
  if (password.length < 12) throw new Error("OWNER_PASSWORD must be at least 12 characters.");
  const admin = createClient(process.env.SUPABASE_URL ?? requireEnv("NEXT_PUBLIC_SUPABASE_URL"), requireEnv("SUPABASE_SECRET_KEY"), { auth: { persistSession: false } });
  const [existing] = await db()<{ id: string }[]>`select id from auth.users where lower(email) = ${email}`;
  let id = existing?.id;
  if (id) {
    const { error } = await admin.auth.admin.updateUserById(id, { password, email_confirm: true });
    if (error) throw error;
  } else {
    const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
    if (error) throw error;
    id = data.user.id;
  }
  await db()`update users set role = 'viewer' where id <> ${id}`;
  await db()`insert into users (id, email, role) values (${id}, ${email}, 'owner') on conflict (id) do update set email = excluded.email, role = 'owner'`;
  console.log(`${email} can now sign in. Remove OWNER_PASSWORD from your .env file.`);
}
main().then(closeDb, (e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
