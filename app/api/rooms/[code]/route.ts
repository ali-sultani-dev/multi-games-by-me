import { NextRequest, NextResponse } from "next/server";
import { fail, requireAuth } from "@/lib/api";
import { getRoom, seen, toPublic } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  try {
    requireAuth(req);
    const { code } = await params;
    const room = getRoom(code);
    seen(room, req.nextUrl.searchParams.get("pid"));
    return NextResponse.json({ room: toPublic(room) });
  } catch (err) {
    return fail(err);
  }
}
