import { redirect } from "next/navigation";
import { signIn } from "@/app/actions";
import { ActionForm } from "@/components/client";
import { currentOwner } from "@/lib/auth";

export const metadata = { title: "Sign in" };
export default async function Login() {
  if (await currentOwner()) redirect("/");
  return (
    <main className="grid min-h-dvh place-items-center bg-rail p-4">
      <div className="w-full max-w-sm rounded-2xl bg-panel p-7">
        <h1 className="text-2xl font-bold">AI Affiliate Agency HQ</h1>
        <p className="mt-1 mb-6 text-sm text-soft">Sign in with the owner account.</p>
        <ActionForm action={signIn} className="space-y-4">
          <div><label className="label" htmlFor="email">Email</label><input className="field" id="email" name="email" type="email" autoComplete="username" required /></div>
          <div><label className="label" htmlFor="password">Password</label><input className="field" id="password" name="password" type="password" autoComplete="current-password" required /></div>
          <button className="btn-main w-full">Sign in</button>
        </ActionForm>
      </div>
    </main>
  );
}
