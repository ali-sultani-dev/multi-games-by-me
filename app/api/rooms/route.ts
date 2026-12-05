import { NextRequest, NextResponse } from "next/server";
import { fail, requireAuth } from "@/lib/api";
import { createRoom, joinRoom, toPublic } from "@/lib/store";

// POST { name } creates a room; POST { name, code } joins one.
export async function POST(req: NextRequest) {
  try {
    requireAuth(req);
    const body = await req.json().catch(() => ({}));
    const { room, player } = body.code ? await joinRoom(String(body.code), body.name) : await createRoom(body.name);
    return NextResponse.json({ room: await toPublic(room), playerId: player.id, secret: player.secret });
  } catch (err) {
    return fail(err);
  }
}
