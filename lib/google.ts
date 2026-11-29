import { google } from "googleapis";
import type { OAuth2Client } from "google-auth-library";
import { prisma } from "@/lib/prisma";

export class GoogleReauthRequiredError extends Error {
  constructor(message = "Google sign-in is required again") {
    super(message);
    this.name = "GoogleReauthRequiredError";
  }
}

/** Returns an OAuth2 client for the user's Google account, refreshing the access token if needed. */
export async function getGoogleAuth(userId: string): Promise<OAuth2Client> {
  const account = await prisma.account.findFirst({ where: { userId, provider: "google" } });
  if (!account?.refresh_token) throw new GoogleReauthRequiredError();

  const client = new google.auth.OAuth2(process.env.AUTH_GOOGLE_ID, process.env.AUTH_GOOGLE_SECRET);
  client.setCredentials({
    access_token: account.access_token ?? undefined,
    refresh_token: account.refresh_token,
    expiry_date: account.expires_at ? account.expires_at * 1000 : undefined,
  });

  // Persist anything Google emits later (e.g. automatic refresh during an API call).
  client.on("tokens", (tokens) => {
    void prisma.account
      .update({
        where: { id: account.id },
        data: {
          access_token: tokens.access_token ?? undefined,
          expires_at: tokens.expiry_date ? Math.floor(tokens.expiry_date / 1000) : undefined,
          refresh_token: tokens.refresh_token ?? undefined,
        },
      })
      .catch(() => console.error("Failed to persist refreshed Google tokens"));
  });

  const expiresSoon = !account.expires_at || account.expires_at * 1000 - Date.now() < 60_000;
  if (expiresSoon) {
    try {
      await client.getAccessToken(); // refreshes; the "tokens" event persists the result
      // Await the write so callers see consistent DB state.
      const c = client.credentials;
      await prisma.account.update({
        where: { id: account.id },
        data: {
          access_token: c.access_token ?? undefined,
          expires_at: c.expiry_date ? Math.floor(c.expiry_date / 1000) : undefined,
          refresh_token: c.refresh_token ?? undefined,
        },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      const code = (err as { response?: { data?: { error?: string } } }).response?.data?.error;
      if (code === "invalid_grant" || msg.includes("invalid_grant")) {
        throw new GoogleReauthRequiredError("Google refresh token was revoked or expired");
      }
      throw err;
    }
  }
  return client;
}
