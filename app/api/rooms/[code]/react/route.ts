import { NextRequest, NextResponse } from "next/server";
import { fail, requireAuth } from "@/lib/api";
import { addReaction } from "@/lib/store";

export async function POST(req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  try {
    requireAuth(req);
    const { code } = await params;
    const { playerId, secret, emoji, id } = await req.json();
    await addReaction(code, playerId, secret, emoji, id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return fail(err);
  }
}
