import { createHash, timingSafeEqual } from "crypto";

export const PASSCODE = process.env.GAME_PASSCODE || "GAMES@LUNCH";
export const AUTH_COOKIE = "lunch_pass";

function token() {
  return createHash("sha256").update(`lunch-ludo:${PASSCODE}`).digest("hex");
}

function same(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export function checkPasscode(input: unknown) {
  return same(String(input ?? "").trim(), PASSCODE);
}

export function authCookieValue() {
  return token();
}

export function isAuthed(cookieValue: string | undefined) {
  return !!cookieValue && same(cookieValue, token());
}
