import Link from "next/link";
export default function NotFound() { return <main className="grid min-h-dvh place-items-center p-6 text-center"><div><h1 className="text-2xl font-bold">Page not found</h1><p className="mt-2 mb-5 text-soft">The item may have been removed.</p><Link href="/" className="btn-main">Go to the dashboard</Link></div></main>; }
