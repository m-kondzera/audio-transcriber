import type { NextAuthConfig } from "next-auth";

export const authConfig = {
  session: { strategy: "jwt" },
  pages: { signIn: "/login" },
  // Credentials-only (self-hosting spec A-1). Google OAuth was dropped:
  // credentials signup has no email verification, so any OAuth linking is an
  // account-takeover vector (S-1), and a self-hosted instance shouldn't
  // depend on Google anyway. The Credentials provider lives in auth.ts.
  providers: [],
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
