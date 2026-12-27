import { NextResponse } from "next/server";
import { getUserFromRequest } from "@/lib/auth";
import { CommerceError, getMenu } from "@/lib/commerce";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const url = new URL(req.url);
  const safeOnly = url.searchParams.get("safeOnly") === "true";
  const user = await getUserFromRequest(req);

  try {
    const data = await getMenu(id, user, { safeOnly });
    return NextResponse.json(data);
  } catch (err) {
    if (err instanceof CommerceError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: err.status }
      );
    }
    return NextResponse.json({ error: "Failed to load menu" }, { status: 500 });
  }
}
