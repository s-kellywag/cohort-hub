import Link from "next/link";

export default function AuthErrorPage() {
  return (
    <main className="flex flex-1 items-center justify-center bg-slate-50 p-6">
      <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <h1 className="text-lg font-semibold text-slate-900">
          That sign-in link didn&apos;t work
        </h1>
        <p className="mt-2 text-sm text-slate-500">
          It may have expired or already been used. Magic links are one-time and
          short-lived — request a fresh one.
        </p>
        <Link
          href="/login"
          className="mt-6 inline-block rounded-lg bg-slate-900 px-4 py-2 font-medium text-white transition hover:bg-slate-800"
        >
          Back to sign in
        </Link>
      </div>
    </main>
  );
}
