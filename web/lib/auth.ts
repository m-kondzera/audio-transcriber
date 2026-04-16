import { prisma } from "./prisma";

const LOCAL_USER_ID = "local-dev";

export type CurrentUser = {
  id: string;
  email: string | null;
};

/**
 * Returns the current user. Today this is a single local dev user; when we
 * swap in Clerk (or similar), change only this function.
 */
export async function getCurrentUser(): Promise<CurrentUser> {
  const user = await prisma.user.upsert({
    where: { id: LOCAL_USER_ID },
    create: { id: LOCAL_USER_ID, email: null },
    update: {},
  });
  return { id: user.id, email: user.email };
}
