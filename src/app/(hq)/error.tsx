"use client";
export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return <div role="alert" className="py-20 text-center"><h1 className="text-2xl font-bold">This page could not load</h1><p className="mt-2 mb-5 text-soft">Your data is safe. Check that the database is reachable, then try again.</p><button className="btn-main" onClick={reset}>Try again</button></div>;
}
