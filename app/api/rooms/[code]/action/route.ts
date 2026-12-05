import { NextRequest, NextResponse } from "next/server";
import { fail, requireAuth } from "@/lib/api";
import { act, toPublic } from "@/lib/store";

export async function POST(req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  try {
    requireAuth(req);
    const { code } = await params;
    const { playerId, secret, action } = await req.json();
    const room = await act(code, playerId, secret, action);
    return NextResponse.json({ room: await toPublic(room) });
  } catch (err) {
    return fail(err);
  }
}
