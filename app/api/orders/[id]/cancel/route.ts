import { NextResponse } from "next/server";
import { getUserFromRequest } from "@/lib/auth";
import { CommerceError, cancelOrder } from "@/lib/commerce";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getUserFromRequest(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  try {
    const order = await cancelOrder(user, id);
    return NextResponse.json({ order });
  } catch (err) {
    if (err instanceof CommerceError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: err.status }
      );
    }
    return NextResponse.json(
      { error: "Failed to cancel order" },
      { status: 500 }
    );
  }
}
