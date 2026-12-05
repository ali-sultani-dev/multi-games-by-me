import { NextRequest, NextResponse } from "next/server";
import { AUTH_COOKIE, isAuthed } from "./auth";
import { GameError } from "./store";

export function requireAuth(req: NextRequest) {
  if (!isAuthed(req.cookies.get(AUTH_COOKIE)?.value)) throw new GameError("Enter the passcode first.", 401);
}

export function fail(err: unknown) {
  if (err instanceof GameError) return NextResponse.json({ error: err.message }, { status: err.status });
  console.error(err);
  return NextResponse.json({ error: "Something went wrong." }, { status: 500 });
}
