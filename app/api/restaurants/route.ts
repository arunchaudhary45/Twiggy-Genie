import { NextResponse } from "next/server";
import { CommerceError, searchRestaurants } from "@/lib/commerce";

function toOptionalNumber(val: string | null): number | undefined {
  if (!val) return undefined;
  const num = Number(val);
  return Number.isFinite(num) ? num : undefined;
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const sortParam = url.searchParams.get("sortBy");
  const sortBy =
    sortParam === "rating" || sortParam === "price" || sortParam === "eta"
      ? sortParam
      : "eta";

  try {
    const restaurants = await searchRestaurants({
      city: url.searchParams.get("city") ?? undefined,
      cuisine: url.searchParams.get("cuisine") ?? undefined,
      vegOnly: url.searchParams.get("vegOnly") === "true",
      maxPrice: toOptionalNumber(url.searchParams.get("maxPrice")),
      minRating: toOptionalNumber(url.searchParams.get("minRating")),
      maxEta: toOptionalNumber(url.searchParams.get("maxEta")),
      openOnly: url.searchParams.get("openOnly") === "true",
      query: url.searchParams.get("q") ?? undefined,
      sortBy,
    });
    return NextResponse.json({ restaurants });
  } catch (err) {
    if (err instanceof CommerceError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: err.status }
      );
    }
    return NextResponse.json(
      { error: "Failed to search restaurants" },
      { status: 500 }
    );
  }
}
