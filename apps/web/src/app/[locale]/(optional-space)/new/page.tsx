import { buttonVariants } from "@rallly/ui";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@rallly/ui/breadcrumb";
import { BarChart2Icon, ShieldAlertIcon } from "lucide-react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import {
  EmptyState,
  EmptyStateDescription,
  EmptyStateFooter,
  EmptyStateIcon,
  EmptyStateTitle,
} from "@/components/empty-state";
import { Link } from "@/components/link";
import { BrandStyle } from "@/features/branding/components/brand-style";
import { loadConferencingOptions } from "@/features/conferencing/loaders";
import { loadInstancePolicy } from "@/features/instance-policy/loaders";
import { CreatePoll } from "@/features/poll/components/create-poll";
import { loadOptionalOpenPollUsage } from "@/features/poll/limit/loaders";
import { getActiveSpaceForUser } from "@/features/space/data";
import { isSpaceBrandingActive } from "@/features/space/utils";
import { Trans } from "@/i18n/client";
import { getTranslation } from "@/i18n/server";
import { getSession } from "@/lib/auth";
import { canUserOrganize, isOidcConfigured } from "@/lib/oidc-roles";

export default async function Page() {
  const session = await getSession();
  const user = session?.user && !session.user.isGuest ? session.user : null;

  if (isOidcConfigured() && !user) {
    redirect("/login?redirectTo=%2Fnew");
  }

  if (!canUserOrganize(user)) {
    return (
      <div className="page-bg-gray-100 absolute inset-0 flex h-dvh items-center justify-center p-4 dark:bg-gray-900">
        <EmptyState className="max-w-md rounded-2xl border bg-background p-8 shadow-sm">
          <EmptyStateIcon>
            <ShieldAlertIcon />
          </EmptyStateIcon>
          <EmptyStateTitle>Accès réservé aux organisateurs</EmptyStateTitle>
          <EmptyStateDescription>
            Votre compte possède le profil Participant (Authentik). Seuls les
            membres du groupe Organisateurs peuvent créer et gérer des sondages.
            Utilisez un lien d&apos;invitation pour voter.
          </EmptyStateDescription>
          <EmptyStateFooter>
            <Link href="/" className={buttonVariants({ variant: "primary" })}>
              Retour à l&apos;accueil
            </Link>
          </EmptyStateFooter>
        </EmptyState>
      </div>
    );
  }

  const userId = user?.id ?? null;

  const space = userId ? await getActiveSpaceForUser(userId) : null;

  if (userId && !space) {
    redirect("/setup");
  }

  const [conferencing, openPollUsage] = await Promise.all([
    loadConferencingOptions({ userId }),
    loadOptionalOpenPollUsage(),
  ]);

  const primaryColor =
    space?.primaryColor &&
    isSpaceBrandingActive({
      ...space,
      spaceBrandingAllowed: (await loadInstancePolicy()).spaceBrandingAllowed,
    })
      ? space.primaryColor
      : null;

  return (
    <div className="page-bg-gray-100 absolute inset-0 h-dvh scroll-pt-16 overflow-auto dark:bg-gray-900">
      {primaryColor ? <BrandStyle primaryColor={primaryColor} /> : null}
      <CreatePoll
        conferencing={conferencing}
        openPollUsage={openPollUsage}
        nav={
          <Breadcrumb>
            <BreadcrumbList>
              <BreadcrumbItem>
                <BreadcrumbLink
                  render={<Link href="/polls" />}
                  className="flex items-center gap-x-2"
                >
                  <BarChart2Icon className="size-4" />
                  <Trans i18nKey="polls" defaults="Polls" />
                </BreadcrumbLink>
              </BreadcrumbItem>
              <BreadcrumbSeparator />
              <BreadcrumbItem>
                <BreadcrumbPage>
                  <Trans i18nKey="newPoll" defaults="New poll" />
                </BreadcrumbPage>
              </BreadcrumbItem>
            </BreadcrumbList>
          </Breadcrumb>
        }
      />
    </div>
  );
}

export async function generateMetadata(props: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const params = await props.params;
  const { t } = await getTranslation(params.locale);
  return {
    title: t("newPoll"),
  };
}
