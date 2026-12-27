import { NextResponse } from "next/server";
import { getUserFromRequest } from "@/lib/auth";
import { clearCart, getCart } from "@/lib/commerce";

export async function GET(req: Request) {
  const user = await getUserFromRequest(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const cart = await getCart(user.id);
  return NextResponse.json({ cart });
}

export async function DELETE(req: Request) {
  const user = await getUserFromRequest(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const cart = await clearCart(user.id);
  return NextResponse.json({ cart });
}
