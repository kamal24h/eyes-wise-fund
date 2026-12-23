import type { SymbolInfo } from "@/types/market";

type Row = Pick<SymbolInfo, "isin" | "ticker" | "companyName">;
export async function GET(request: Request) {
  const raw = new URL(request.url).searchParams.get("q")?.trim() || "";
  if (!raw || raw.length > 150) return Response.json([]);
  const base =
    process.env.INTERNAL_API_URL ||
    process.env.NEXT_PUBLIC_API_URL ||
    "http://localhost:5000";
  const query = raw.replace(/ي/g, "ی").replace(/ك/g, "ک").replace(/\s+/g, " ");
  async function lookup(term: string): Promise<Row[]> {
    const response = await fetch(
      `${base}/api/symbols?search=${encodeURIComponent(term)}`,
      {
        cache: "no-store",
        signal: AbortSignal.any([request.signal, AbortSignal.timeout(9000)]),
      },
    );
    if (!response.ok) throw Error("Symbol search unavailable");
    return response.json();
  }
  try {
    let rows = await lookup(query);
    if (!rows.length && query !== raw) rows = await lookup(raw);
    const rank = (r: Row) =>
      r.ticker === query
        ? 0
        : r.companyName === query
          ? 1
          : r.ticker.startsWith(query)
            ? 2
            : 3;
    return Response.json(rows.sort((a, b) => rank(a) - rank(b)));
  } catch {
    return Response.json({ error: "Search unavailable" }, { status: 502 });
  }
}
