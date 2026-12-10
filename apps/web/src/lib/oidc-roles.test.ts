import { afterEach, describe, expect, it } from "vitest";
import {
  canUserOrganize,
  extractOidcGroups,
  isOidcConfigured,
  resolveOidcUserRole,
} from "@/lib/oidc-roles";

describe("oidc-roles", () => {
  const originalEnv = {
    OIDC_CLIENT_ID: process.env.OIDC_CLIENT_ID,
    OIDC_CLIENT_SECRET: process.env.OIDC_CLIENT_SECRET,
    OIDC_DISCOVERY_URL: process.env.OIDC_DISCOVERY_URL,
  };

  afterEach(() => {
    for (const [key, value] of Object.entries(originalEnv)) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
  });

  describe("extractOidcGroups", () => {
    it("extracts trimmed string groups from an array", () => {
      expect(
        extractOidcGroups({ groups: [" Organisateurs ", "Participants", 42] }),
      ).toEqual(["Organisateurs", "Participants"]);
    });

    it("extracts comma-separated groups from a string", () => {
      expect(
        extractOidcGroups({ groups: "Organisateurs, authentik Admins" }),
      ).toEqual(["Organisateurs", "authentik Admins"]);
    });

    it("returns an empty array when groups claim is absent", () => {
      expect(extractOidcGroups({})).toEqual([]);
    });
  });

  describe("resolveOidcUserRole", () => {
    it("maps Organisateurs group to admin", () => {
      expect(resolveOidcUserRole({ groups: ["Organisateurs"] })).toBe("admin");
    });

    it("matches group names case-insensitively", () => {
      expect(resolveOidcUserRole({ groups: ["organisateurs"] })).toBe("admin");
      expect(resolveOidcUserRole({ groups: ["Authentik Admins"] })).toBe(
        "admin",
      );
    });

    it("maps Participants or empty groups to user", () => {
      expect(resolveOidcUserRole({ groups: ["Participants"] })).toBe("user");
      expect(resolveOidcUserRole({ groups: [] })).toBe("user");
      expect(resolveOidcUserRole({})).toBe("user");
    });
  });

  describe("canUserOrganize", () => {
    it("allows everyone when OIDC is disabled", () => {
      expect(canUserOrganize({ role: "user", isGuest: false }, false)).toBe(
        true,
      );
      expect(canUserOrganize(null, false)).toBe(true);
    });

    it("allows only non-guest admins when OIDC is enabled", () => {
      expect(canUserOrganize({ role: "admin", isGuest: false }, true)).toBe(
        true,
      );
      expect(canUserOrganize({ role: "user", isGuest: false }, true)).toBe(
        false,
      );
      expect(canUserOrganize({ role: "admin", isGuest: true }, true)).toBe(
        false,
      );
      expect(canUserOrganize(null, true)).toBe(false);
    });
  });

  describe("isOidcConfigured", () => {
    it("returns true only when all three OIDC variables are set", () => {
      delete process.env.OIDC_CLIENT_ID;
      delete process.env.OIDC_CLIENT_SECRET;
      delete process.env.OIDC_DISCOVERY_URL;
      expect(isOidcConfigured()).toBe(false);

      process.env.OIDC_CLIENT_ID = "client";
      process.env.OIDC_CLIENT_SECRET = "secret";
      process.env.OIDC_DISCOVERY_URL = "http://auth/.well-known";
      expect(isOidcConfigured()).toBe(true);
    });
  });
});
