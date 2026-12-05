import { NextRequest, NextResponse } from "next/server";
import { fail, requireAuth } from "@/lib/api";
import { joinTable, toPublic } from "@/lib/store";

// POST { name } joins the shared table (or its waiting list if a game is on).
export async function POST(req: NextRequest) {
  try {
    requireAuth(req);
    const body = await req.json().catch(() => ({}));
    const { room, player } = await joinTable(body.name);
    return NextResponse.json({ room: await toPublic(room), playerId: player.id, secret: player.secret });
  } catch (err) {
    return fail(err);
  }
}
