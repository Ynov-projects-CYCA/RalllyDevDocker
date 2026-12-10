import type { Metadata } from "next";
import { loadOptionalOpenPollUsage } from "@/features/poll/limit/loaders";
import {
  loadParticipantPollStatusCounts,
  loadPollStatusCounts,
} from "@/features/poll/loaders";
import {
  loadActiveSpace,
  loadUpcomingEventCount,
} from "@/features/space/loaders";
import { defineAbilityForMember } from "@/features/space/member/ability";
import { loadUser, loadUserHasNoAccounts } from "@/features/user/loaders";
import { getTranslation } from "@/i18n/server";
import { canUserOrganize, isOidcConfigured } from "@/lib/oidc-roles";
import { DashboardHome } from "./dashboard-home";

export default async function Page() {
  const user = await loadUser();
  const canOrganize = canUserOrganize(user);
  const oidcManagedRole = isOidcConfigured();

  const [
    space,
    pollStatusCounts,
    openPollUsage,
    upcomingEventCount,
    hasNoAccounts,
  ] = await Promise.all([
    loadActiveSpace(),
    canOrganize ? loadPollStatusCounts() : loadParticipantPollStatusCounts(),
    canOrganize ? loadOptionalOpenPollUsage() : Promise.resolve(null),
    loadUpcomingEventCount(),
    loadUserHasNoAccounts(),
  ]);

  const ability = defineAbilityForMember({ user: { id: user.id }, space });

  return (
    <DashboardHome
      openPollCount={pollStatusCounts.open}
      openPollUsage={openPollUsage}
      upcomingEventCount={upcomingEventCount}
      memberCount={space.memberCount}
      seatCount={space.seatCount}
      hasNoAccounts={hasNoAccounts}
      canManageBilling={canOrganize && ability.can("manage", "Billing")}
      canManageMembers={canOrganize && space.role === "admin"}
      canOrganize={canOrganize}
      oidcManagedRole={oidcManagedRole}
    />
  );
}

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getTranslation();
  return {
    title: t("home", {
      defaultValue: "Home",
    }),
  };
}
