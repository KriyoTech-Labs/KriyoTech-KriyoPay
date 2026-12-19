import { NextRequest, NextResponse } from "next/server";

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  // API routes may intentionally use trailing slashes (for example, DRF routers).
  // Let the upstream API handle them without Next.js changing the request path.
  if (pathname === "/api" || pathname.startsWith("/api/"))
    return NextResponse.next();

  if (pathname.length > 1 && pathname.endsWith("/")) {
    const normalized = request.nextUrl.clone();
    normalized.pathname = pathname.replace(/\/+$/, "");
    return NextResponse.redirect(normalized, 308);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
