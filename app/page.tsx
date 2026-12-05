import { cookies } from "next/headers";
import { AUTH_COOKIE, isAuthed } from "@/lib/auth";
import Login from "@/components/Login";
import Game from "@/components/Game";

export const dynamic = "force-dynamic";

export default async function Page() {
  const jar = await cookies();
  return isAuthed(jar.get(AUTH_COOKIE)?.value) ? <Game /> : <Login />;
}
