import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { auth } from "@/lib/auth";

// Proxy runs on Node in Next 16, so it can read database sessions via auth().
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // /api/sync and /api/classify check their own CRON_SECRET bearer token; let it through to the handler.
  if ((pathname === "/api/sync" || pathname === "/api/classify") && request.headers.get("authorization")?.startsWith("Bearer ")) {
    return NextResponse.next();
  }

  const session = await auth();
  if (session?.user) return NextResponse.next();

  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.redirect(new URL("/signin", request.url));
}

export const config = {
  // Skip auth routes, the sign-in page and static assets.
  matcher: ["/((?!api/auth|signin|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
