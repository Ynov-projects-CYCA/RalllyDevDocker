# Fonctionnalités du Projet

Ce document recense l'ensemble des fonctionnalités développées au-dessus du socle Rallly v4, leurs règles métier, les fichiers clés concernés et les scénarios de validation.

---

## Vue d'ensemble des 4 features

| # | Fonctionnalité | Branche / PR | Périmètre principal | Tests associés |
|---|---|---|---|---|
| **1** | **Feature 1** — Verrouillage de l'identification du votant par OAuth | `feat/1-lock-voter-identification-oauth` (PR #6) + `fix/oidc-group-roles` | Session Authentik obligatoire pour voter, nom/e-mail certifiés, permissions par groupe Authentik (`Organisateurs` / `Participants`) | `apps/web/src/lib/oidc-roles.test.ts` + validation E2E Docker |
| **2** | **Feature 2** — Masquage des réponses des participants | `feat/2-add-anonymous-vote` (PR #5) | Masquage des votes jusqu'à clôture/finalisation ou atteinte d'un seuil | `apps/web/tests/hidden-responses.spec.ts` |
| **3** | **Feature #1677** — Prévention des votes passés | `feat/1677-prevent-past-votes` (PR #4) | Désactivation UI + rejet serveur des créneaux expirés | `apps/web/tests/prevent-past-votes.spec.ts` |
| **4** | **Feature 11** — Invitations nominatives par e-mail | `feat/11-email-invitations` (PR #1) | Prénom obligatoire + message personnel facultatif dans l'e-mail d'invitation | `apps/web/tests/personalized-email-invites.spec.ts` |

---

## 1. Feature 1 : Verrouillage de l'identification du votant par OAuth

### Objectif
Empêcher le vote anonyme et l'usurpation d'identité lorsque la fédération OIDC Authentik est activée : chaque vote est rattaché de façon non falsifiable à un compte Authentik certifié.

### Comportement implémenté
- **Backend** (`apps/web/src/features/poll/participant/actions.ts`, `apps/web/src/features/poll/data.ts`) :
  - Lorsque OIDC est actif, `addParticipantAction` refuse toute requête non authentifiée ou invitée (`UNAUTHORIZED`).
  - L'identité enregistrée sur le participant (`userId`, `name`, `email`) provient strictement de la session serveur Authentik.
  - `renameParticipantAction` bloque le changement de nom (`FORBIDDEN`) dès qu'un participant est lié à un compte certifié IdP.
- **Interface** (`apps/web/src/features/poll/components/new-participant-modal.tsx`, `participant-dropdown.tsx`, `desktop-poll/participant-row*.tsx`, `mobile-poll.tsx`) :
  - Si l'utilisateur n'est pas connecté : affichage d'un panneau *Connexion requise pour voter* avec bouton *Se connecter avec Authentik* conservant l'URL de retour sur le sondage.
  - Si l'utilisateur est connecté : champs Nom et E-mail pré-remplis en lecture seule avec mention *Certifié Authentik*.
  - Masquage de l'action *Changer de nom* pour les participants certifiés.
  - Affichage de l'e-mail certifié sous le nom du votant (vues desktop et mobile).

- **Permissions par rôle Authentik** (`apps/web/src/lib/oidc-roles.ts`, `apps/web/src/lib/auth.ts`, `apps/web/src/trpc/routers/polls.ts`) :
  - L'authentification Authentik reste ouverte aux `Organisateurs` et aux `Participants` afin que tout votant puisse s'identifier.
  - À chaque connexion OIDC, le claim `groups` synchronise le rôle dans Rallly : seuls les membres d'`Organisateurs` peuvent créer et gérer des sondages (`/new`, `trpc.polls.make`, `/members`, `/control-panel`), tandis que les `Participants` peuvent voter avec leur identité certifiée (voir [SECURITY_AND_AUTH.md](./SECURITY_AND_AUTH.md)).

### Scénario de démonstration
1. Se connecter avec `organisateur-rallly@ynov.com` -> créer un sondage -> copier son lien public `/invite/[id]`.
2. Ouvrir le lien `/invite/[id]` en fenêtre privée -> sélectionner des créneaux -> valider : la fenêtre impose la connexion Authentik.
3. Se connecter avec `participant-rallly@ynov.com` -> revenir automatiquement sur le sondage : le nom et l'e-mail sont pré-remplis et verrouillés.
4. Enregistrer le vote -> vérifier l'affichage du nom et de l'e-mail certifié dans la grille, l'absence de renommage, et le blocage de `/new` pour le profil Participant.

---

## 2. Feature 2 : Masquage des réponses des autres participants

### Objectif
Éviter le biais de conformité lors des votes en masquant les réponses des autres participants jusqu'à la clôture/finalisation du sondage ou jusqu'à ce qu'un nombre minimal de réponses soit atteint.

### Comportement implémenté
- **Modèle de données** (`packages/database/prisma/models/poll.prisma` + migration dédiée) :
  - Champs `hideResponses` (booléen) et `responseRevealThreshold` (entier optionnel : `null` = révélation à la clôture/finalisation ; entier `N` = révélation dès `N` participants).
- **Logique serveur & UI** (`apps/web/src/features/poll/utils.ts`, `vote/loaders.ts`, `forms/poll-settings.tsx`, `hidden-responses-notice.tsx`, `trpc/routers/polls.ts`) :
  - Options de configuration dans les paramètres du sondage (création et édition).
  - Filtrage côté serveur des réponses des autres participants tant que la condition de révélation n'est pas remplie (l'organisateur conserve toujours la visibilité complète ; chaque votant voit sa propre réponse).
  - Bandeau explicatif affiché aux participants indiquant la condition de révélation.

### Validation
```bash
pnpm --filter @rallly/web exec vitest run src/features/poll/utils.test.ts src/features/poll/components/forms/poll-settings.test.tsx
pnpm --filter @rallly/web exec playwright test tests/hidden-responses.spec.ts
```

---

## 3. Feature #1677 : Prévention des votes sur les créneaux passés

### Objectif
Empêcher les participants de voter ou de modifier un vote sur une date ou un créneau horaire déjà dépassé.

### Comportement implémenté
- **Détection et blocage côté client** (`apps/web/src/features/poll/components/option-expiration.tsx`, `voting-form.tsx`, `vote-form.tsx`, `new-participant-modal.tsx`, `desktop-poll/`, `mobile-poll/`) :
  - Rafraîchissement automatique de l'état d'expiration des options (au focus fenêtre et changement de visibilité).
  - Désactivation visuelle et fonctionnelle des créneaux passés dans toutes les vues de vote (liste, semaine, calendrier, mobile et desktop).
- **Garantie côté serveur** (`apps/web/src/features/poll/participant/mutations.ts`, `apps/web/src/features/poll/utils.ts`) :
  - Rejet serveur des votes portant sur des options expirées (`expiredOptions`) avec message d'erreur explicite invitant à revoir la sélection.

### Validation
```bash
pnpm --filter @rallly/web exec vitest run src/features/poll/components/option-expiration.test.tsx src/features/poll/components/voting-form.test.tsx
pnpm --filter @rallly/web exec playwright test tests/prevent-past-votes.spec.ts
```

---

## 4. Feature 11 : Invitations nominatives par e-mail

### Objectif
Permettre à l'organisateur d'un sondage d'inviter personnellement un destinataire depuis la fenêtre **Partager**, avec son prénom et un message facultatif.

### Comportement implémenté
- **Validation & formulaire** (`apps/web/src/features/poll/invite/schema.ts`, `actions.ts`, `mutations.ts`, `components/invite-by-email.tsx`) :
  - Prénom du destinataire obligatoire (1 à 100 caractères).
  - Message personnel facultatif (1 000 caractères maximum, multi-lignes pris en charge).
  - Messages d'erreur traduits en français et en anglais, conservation de la saisie en cas d'échec et blocage de double envoi.
- **Template e-mail** (`packages/emails/src/templates/poll-invite.tsx`) :
  - Salutation nominative et inclusion du message personnalisé dans l'e-mail, tout en conservant le lien individuel existant. Aucune migration BDD requise.

### Scénario de démonstration
1. Se connecter en tant qu'**Organisateur**, créer un sondage et ouvrir **Partager**.
2. Saisir le prénom (`Alice`), l'adresse (`alice@example.com`) et un message personnel, puis cliquer sur **Envoyer l'invitation**.
3. Ouvrir **Mailpit** (`http://mail.localhost` en local ou `http://mail.10.2.192.7.nip.io:8081` sur la VM) et vérifier la salutation, le message et le lien individuel.
4. Ouvrir le lien en fenêtre privée pour vérifier l'accès au sondage.

### Validation
```bash
pnpm --filter @rallly/web exec vitest run src/features/poll/invite/schema.test.ts
pnpm --filter @rallly/emails exec vitest run src/templates/poll-invite.test.tsx
pnpm --filter @rallly/web exec playwright test tests/personalized-email-invites.spec.ts
```
