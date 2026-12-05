import { NextRequest, NextResponse } from "next/server";
import { AUTH_COOKIE, authCookieValue, checkPasscode } from "@/lib/auth";

const attempts = new Map<string, { count: number; until: number }>();

export async function POST(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const now = Date.now();
  const a = attempts.get(ip);
  if (a && a.until > now && a.count >= 10) {
    return NextResponse.json({ error: "Too many tries. Wait a minute and try again." }, { status: 429 });
  }

  const body = await req.json().catch(() => ({}));
  if (!checkPasscode(body.passcode)) {
    const next = a && a.until > now ? { count: a.count + 1, until: a.until } : { count: 1, until: now + 60000 };
    attempts.set(ip, next);
    return NextResponse.json({ error: "Wrong passcode." }, { status: 401 });
  }

  attempts.delete(ip);
  const res = NextResponse.json({ ok: true });
  const https = req.headers.get("x-forwarded-proto") === "https" || req.nextUrl.protocol === "https:";
  res.cookies.set(AUTH_COOKIE, authCookieValue(), {
    httpOnly: true,
    sameSite: "lax",
    secure: https,
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
  return res;
}
