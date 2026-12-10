import Link from "next/link";
import { requirePageEnabled } from "@/lib/flags";
import { createClient } from "@/lib/db/server";
import type { ResidentialRow } from "@/lib/db/types";

export const metadata = { title: "Trips" };

export default async function ResidentialsPage() {
  await requirePageEnabled("/residentials");
  const supabase = await createClient();

  const { data: residentials } = await supabase
    .from("residentials")
    .select("id, name, location, start_date, end_date, sort_order, created_at")
    .order("start_date", { ascending: true });
  const rows = (residentials ?? []) as ResidentialRow[];

  // Per-week stay counts for a quick overview.
  const { data: stays } = await supabase
    .from("stays")
    .select("residential_id, open_to_share");
  const stayCount = new Map<string, number>();
  const shareCount = new Map<string, number>();
  for (const s of (stays ?? []) as { residential_id: string; open_to_share: boolean }[]) {
    stayCount.set(s.residential_id, (stayCount.get(s.residential_id) ?? 0) + 1);
    if (s.open_to_share)
      shareCount.set(s.residential_id, (shareCount.get(s.residential_id) ?? 0) + 1);
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-display text-[28px] font-semibold text-[#0E151B] sm:text-[32px]">Trips</h1>
        <p className="mt-1 text-sm text-[#5A656B]">
          Our in-person trip weeks. Open one to see who&apos;s staying where,
          who&apos;s open to sharing, and what&apos;s planned — and to RSVP.
        </p>
      </div>

      {rows.length === 0 ? (
        <p className="rounded-2xl border border-[#E5E9EB] bg-white p-6 text-sm text-[#9AA2A6]">
          No trips have been set yet. An admin can add them on the
          Admin page.
        </p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2">
          {rows.map((r) => (
            <li key={r.id}>
              <Link
                href={`/residentials/${r.id}`}
                className="block rounded-2xl border border-[#F0E3CE] bg-[#FBF6EE] p-5 transition hover:bg-[#F5ECDD]"
              >
                <p className="text-xs font-bold uppercase tracking-wide text-[#B0792E]">
                  {formatRange(r.start_date, r.end_date)}
                </p>
                <h2 className="mt-1 font-display text-lg font-semibold text-[#3A2A12]">
                  🏫 {r.name}
                </h2>
                {r.location ? (
                  <p className="text-sm text-[#8A6A3A]">{r.location}</p>
                ) : null}
                <p className="mt-3 text-sm text-[#8A6A3A]">
                  {stayCount.get(r.id) ?? 0} staying ·{" "}
                  {shareCount.get(r.id) ?? 0} open to sharing
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function formatRange(start: string, end: string): string {
  const s = new Date(`${start}T00:00:00`);
  const e = new Date(`${end}T00:00:00`);
  const opts: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" };
  return `${s.toLocaleDateString(undefined, opts)} – ${e.toLocaleDateString(undefined, { ...opts, year: "numeric" })}`;
}
