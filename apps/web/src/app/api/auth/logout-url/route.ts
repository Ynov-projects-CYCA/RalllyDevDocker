import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { getOidcEndSessionUrl, isOidcConfigured } from "@/lib/oidc-roles";

export const dynamic = "force-dynamic";

export function GET(request: NextRequest) {
  if (!isOidcConfigured()) {
    return NextResponse.json({ url: null });
  }

  const endSessionUrl = getOidcEndSessionUrl();
  if (!endSessionUrl) {
    return NextResponse.json({ url: null });
  }

  const baseUrl = (
    process.env.NEXT_PUBLIC_BASE_URL || request.nextUrl.origin
  ).replace(/\/+$/, "");
  const postLogoutRedirect = encodeURIComponent(`${baseUrl}/login`);

  return NextResponse.json({
    url: `${endSessionUrl}?post_logout_redirect_uri=${postLogoutRedirect}`,
  });
}
