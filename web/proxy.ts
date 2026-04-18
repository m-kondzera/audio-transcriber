import NextAuth from "next-auth";
import { NextResponse } from "next/server";
import { authConfig } from "@/auth.config";

const { auth } = NextAuth(authConfig);

const APP_PREFIXES = ["/library", "/new", "/settings", "/t/"];
const AUTH_ROUTES = new Set(["/", "/login", "/signup"]);

export default auth((req) => {
  const { pathname } = req.nextUrl;
  const isAuthed = !!req.auth?.user?.id;

  if (isAuthed && AUTH_ROUTES.has(pathname)) {
    return NextResponse.redirect(new URL("/library", req.nextUrl));
  }

  if (!isAuthed && APP_PREFIXES.some((p) => pathname.startsWith(p))) {
    const url = new URL("/login", req.nextUrl);
    url.searchParams.set("from", pathname);
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
});

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|.*\\.).*)"],
};
