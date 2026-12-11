export type OidcUserRole = "admin" | "user";

const ORGANIZER_GROUP_NAMES = new Set(["organisateurs", "authentik admins"]);

/**
 * Checks whether OIDC authentication is configured via process.env directly
 * (avoids importing @/env so unit tests without production secrets still run).
 */
export function isOidcConfigured(): boolean {
  return Boolean(
    process.env.OIDC_CLIENT_ID &&
      process.env.OIDC_CLIENT_SECRET &&
      process.env.OIDC_DISCOVERY_URL,
  );
}

/**
 * Extracts normalized group names from an OIDC profile payload (e.g. Authentik
 * sends `groups: ["Organisateurs"]` in the standard `profile` scope).
 */
export function extractOidcGroups(profile: Record<string, unknown>): string[] {
  const raw = profile.groups;

  if (Array.isArray(raw)) {
    return raw
      .filter((item): item is string => typeof item === "string")
      .map((item) => item.trim())
      .filter(Boolean);
  }

  if (typeof raw === "string") {
    return raw
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);
  }

  return [];
}

/**
 * Maps Authentik OIDC groups to Rallly's UserRole:
 * - Members of "Organisateurs" (or "authentik Admins") -> "admin"
 * - Everyone else (including "Participants") -> "user"
 */
export function resolveOidcUserRole(
  profile: Record<string, unknown>,
): OidcUserRole {
  const groups = extractOidcGroups(profile);
  const isOrganizer = groups.some((group) =>
    ORGANIZER_GROUP_NAMES.has(group.toLowerCase()),
  );
  return isOrganizer ? "admin" : "user";
}

/**
 * Determines whether a user may create/manage polls and organizer surfaces.
 * When OIDC is disabled (e.g. local non-OIDC dev or CI tests), Rallly's
 * standard behavior applies and all non-banned users can organize.
 */
export function canUserOrganize(
  user: { role?: OidcUserRole | string; isGuest?: boolean } | null | undefined,
  oidcEnabled = isOidcConfigured(),
): boolean {
  if (!oidcEnabled) {
    return true;
  }
  return Boolean(user && !user.isGuest && user.role === "admin");
}

/**
 * Derives the OIDC RP-Initiated Logout (end-session) URL from OIDC_DISCOVERY_URL
 * so local (`auth.localhost`) and VM (`auth.10.2.192.7.nip.io:8081`) work with
 * the same Docker image without hardcoding a hostname in client code.
 */
export function getOidcEndSessionUrl(
  discoveryUrl = process.env.OIDC_DISCOVERY_URL,
): string | null {
  const trimmed = discoveryUrl?.trim();
  if (!trimmed) {
    return null;
  }

  const discoverySuffix = "/.well-known/openid-configuration";
  if (trimmed.endsWith(discoverySuffix)) {
    return `${trimmed.slice(0, -discoverySuffix.length)}/end-session/`;
  }

  return null;
}
