import { NextRequest, NextResponse } from "next/server";
import { fail, requireAuth } from "@/lib/api";
import { getRoom, recentReactions, seen, toPublic } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  try {
    requireAuth(req);
    const { code } = await params;
    await seen(code, req.nextUrl.searchParams.get("pid"));
    const room = await getRoom(code);
    const reactions = room.status === "playing" ? await recentReactions(code) : [];
    return NextResponse.json({ room: await toPublic(room), reactions });
  } catch (err) {
    return fail(err);
  }
}
