import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getCurrentUser } from "@/lib/auth";
import {
  getPreferences,
  setPreferences,
  PreferencesPartialSchema,
  PreferencesParseError,
} from "@/lib/prefs";

export const runtime = "nodejs";

export async function GET(): Promise<Response> {
  const user = await getCurrentUser();
  try {
    const prefs = await getPreferences(user.id);
    return NextResponse.json({ preferences: prefs });
  } catch (e) {
    if (e instanceof PreferencesParseError) {
      return NextResponse.json(
        { error: "preferences_invalid" },
        { status: 500 },
      );
    }
    throw e;
  }
}

export async function PATCH(req: Request): Promise<Response> {
  const user = await getCurrentUser();
  const body = await req.json().catch(() => ({}));
  const parsed = PreferencesPartialSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "invalid", issues: parsed.error.issues },
      { status: 400 },
    );
  }
  try {
    const next = await setPreferences(user.id, parsed.data);
    (await cookies()).set("scribe_theme", next.theme, {
      httpOnly: false,
      sameSite: "lax",
      maxAge: 60 * 60 * 24 * 365,
      path: "/",
    });
    return NextResponse.json({ preferences: next });
  } catch (e) {
    if (e instanceof PreferencesParseError) {
      return NextResponse.json(
        { error: "preferences_invalid" },
        { status: 500 },
      );
    }
    throw e;
  }
}
