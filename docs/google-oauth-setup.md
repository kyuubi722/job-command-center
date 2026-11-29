# Google OAuth setup

Do these steps in the Google Cloud Console yourself. The app needs a Google OAuth client so Google can tell you apart from any other app, and so you can grant it read-only access to your Gmail and Calendar.

1. **Create a project** at https://console.cloud.google.com (project picker, then New Project, name it e.g. "job-command-center"). Every API, consent screen and credential lives inside a project.
2. **Enable the APIs.** Go to APIs & Services, then Library, and enable "Gmail API" and "Google Calendar API". Google rejects calls to APIs that are not enabled for the project, even with a valid token.
3. **Configure the OAuth consent screen** (APIs & Services, then OAuth consent screen / Google Auth Platform). Choose user type **External** (Internal needs a Google Workspace org). This is the screen you see when granting access.
4. **Add the scopes** (Data Access / Scopes): `.../auth/gmail.readonly` and `.../auth/calendar.readonly`, plus `openid`, `email`, `profile`. Scopes you don't declare here can be blocked at sign-in, and keeping them read-only limits the damage if a token ever leaks.
5. **Add yourself as a test user** (Audience / Test users). While the app is in Testing, only listed accounts can sign in.
6. **Understand Testing vs In production.**
   - In **Testing**, refresh tokens expire after **7 days**, so the background sync would stop weekly until you sign in again (the app throws `GoogleReauthRequiredError` then).
   - Publishing to **In production** removes the 7-day expiry. Because gmail.readonly is a restricted scope, Google shows an "unverified app" warning and caps unverified apps at 100 users. For a personal app that is fine: you click Advanced, then "Go to app (unsafe)" once, and you never submit for verification.
7. **Create the OAuth client** (Credentials, then Create credentials, then OAuth client ID, type **Web application**). Add Authorized redirect URIs:
   - `http://localhost:3000/api/auth/callback/google` (local dev)
   - `https://<YOUR-RAILWAY-URL>/api/auth/callback/google` (placeholder, fill in after deploy)

   Google only redirects back to URIs registered here, which stops others hijacking the sign-in.
8. **Copy the credentials into `.env`**: `AUTH_GOOGLE_ID` (client ID) and `AUTH_GOOGLE_SECRET` (client secret), and set `ALLOWED_EMAILS` to your Google address. The secret stays server-side only; never commit it.
9. Restart `npm run dev` and sign in at http://localhost:3000/signin. The first sign-in stores your refresh token in the database, which is what lets background sync run without you.
