import NextAuth from "next-auth";
import { NextResponse } from "next/server";
import { authConfig } from "@/auth.config";

const { auth } = NextAuth(authConfig);

const APP_PREFIXES = ["/library", "/settings", "/t/"];
const AUTH_ROUTES = new Set(["/", "/login", "/signup"]);

// API routes NextAuth itself needs, plus the backend-reachability probe —
// everything else under /api requires a session.
const OPEN_API_PREFIXES = ["/api/auth"];
const OPEN_API_ROUTES = new Set(["/api/health"]);

export default auth((req) => {
  const { pathname } = req.nextUrl;
  const isAuthed = !!req.auth?.user?.id;

  // API routes get 401 JSON instead of a 307 to the login page — an expired
  // session mid-app otherwise feeds login HTML to fetch() callers.
  if (pathname.startsWith("/api")) {
    if (
      OPEN_API_PREFIXES.some((p) => pathname.startsWith(p)) ||
      OPEN_API_ROUTES.has(pathname)
    ) {
      return NextResponse.next();
    }
    if (!isAuthed) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }
    return NextResponse.next();
  }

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
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.).*)"],
};
