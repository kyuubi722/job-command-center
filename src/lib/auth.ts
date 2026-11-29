import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import { PrismaAdapter } from "@auth/prisma-adapter";
import { prisma } from "@/lib/prisma";

const allowedEmails = () =>
  (process.env.ALLOWED_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);

export const { handlers, auth, signIn, signOut } = NextAuth({
  // Cast: the adapter's PrismaClient type doesn't match Prisma 7's custom-output client.
  adapter: PrismaAdapter(prisma as unknown as Parameters<typeof PrismaAdapter>[0]),
  session: { strategy: "database" },
  providers: [
    Google({
      authorization: {
        params: {
          scope:
            "openid email profile https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/calendar.readonly",
          access_type: "offline", // ask Google for a refresh token
          prompt: "consent", // force it to be re-issued on every sign-in
        },
      },
    }),
  ],
  pages: { signIn: "/signin", error: "/signin" },
  callbacks: {
    async signIn({ user, account }) {
      const email = user.email?.toLowerCase();
      if (!email || !allowedEmails().includes(email)) return false;

      // The adapter only stores tokens on first link; refresh them on later sign-ins.
      if (account?.provider === "google") {
        const data = {
          access_token: account.access_token ?? undefined,
          expires_at: account.expires_at ?? undefined,
          scope: account.scope ?? undefined,
          id_token: account.id_token ?? undefined,
          // Never overwrite a stored refresh token with an empty one.
          refresh_token: account.refresh_token || undefined,
        };
        await prisma.account.updateMany({
          where: { provider: "google", providerAccountId: account.providerAccountId },
          data,
        });
      }
      return true;
    },
    session({ session, user }) {
      session.user.id = user.id;
      return session;
    },
  },
});
