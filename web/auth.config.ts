import type { NextAuthConfig } from "next-auth";
import Google from "next-auth/providers/google";

// Google sign-in is optional: enabled only when OAuth credentials are
// configured, so a self-hosted deploy without them gets credentials-only
// auth and no dead "Continue with Google" button (spec A-1).
export const googleEnabled = Boolean(
  process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET,
);

export const authConfig = {
  session: { strategy: "jwt" },
  pages: { signIn: "/login" },
  providers: googleEnabled
    ? [
        // No allowDangerousEmailAccountLinking: credentials signup has no email
        // verification, so auto-linking would let an attacker who pre-registered
        // a victim's email keep password access after the victim's Google
        // sign-in linked the accounts (S-1).
        Google({
          clientId: process.env.AUTH_GOOGLE_ID,
          clientSecret: process.env.AUTH_GOOGLE_SECRET,
        }),
      ]
    : [],
  callbacks: {
    async jwt({ token, user }) {
      if (user?.id) token.sub = user.id;
      return token;
    },
    async session({ session, token }) {
      if (session.user && token.sub) session.user.id = token.sub;
      return session;
    },
  },
} satisfies NextAuthConfig;
