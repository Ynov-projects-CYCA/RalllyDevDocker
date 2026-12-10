# Sécurité, Authentification SSO (Authentik) et Gestion des Rôles

Ce document centralise la configuration Authentik (OIDC/SSO), le modèle de sécurité de l'infrastructure, le cycle de vie des comptes entre Authentik et Rallly, la matrice des permissions applicatives et l'utilisation du seeder.

---

## 1. Principes de sécurité de la stack

- **Cloisonnement réseau** : bases de données isolées sur des réseaux Docker dédiés (`authentik-internal-net` en mode `internal: true`, `rallly-internal-net`). Sur la VM, seuls Traefik (port `8081`) et les services exposés derrière le reverse proxy sont accessibles, uniquement depuis le réseau campus ou le VPN NetBird.
- **Secrets hors Git** : les variables sensibles (`.env`, jetons GHCR, clés de session `SECRET_PASSWORD`, secrets OIDC) ne sont jamais versionnées dans le dépôt ni intégrées dans l'image Docker. Sur la VM, `.env` est conservé en mode `600` (`root`).
- **Durcissement des actions Rallly** :
  - Validation systématique côté serveur (tRPC, Next Safe Action, Zod) : les restrictions d'interface ne sont jamais la seule ligne de défense.
  - Verrouillage OAuth des votes (Feature 1) : l'identité enregistrée sur chaque vote (`userId`, `name`, `email`) est extraite de la session serveur certifiée, jamais des champs envoyés par le navigateur.
  - Auto-promotion bloquée : lorsque OIDC est actif, l'action `/admin-setup` (`makeMeAdminAction`) est rejetée (`FORBIDDEN`) afin que les rôles restent uniquement pilotés par Authentik.
- **Points d'amélioration connus** :
  - Les interfaces de la VM utilisent actuellement HTTP sur le réseau privé VPN ; l'activation de HTTPS (TLS) est à prévoir pour une exposition hors réseau privé.
  - La branche `main` doit rester protégée (revue de PR obligatoire), car tout push sur `main` déclenche un déploiement automatique sur le runner de la VM.

---

## 2. Configuration Authentik (OIDC & Single Log-Out)

### Accès administration
- **Local** : `http://auth.localhost` (compte initial configuré : `admin@rallly.local` / `AdminDevDocker2026!`).
- **VM** : `http://auth.10.2.192.7.nip.io:8081` (compte administrateur : `akadmin`).

### Provider OAuth2 / OpenID Connect
- **Type de client** : `Confidential` (PKCE activé côté Rallly).
- **Scopes** : `openid`, `profile`, `email`. Le scope `profile` par défaut d'Authentik inclut automatiquement le claim `groups` (`[group.name for group in request.user.ak_groups.all()]`).
- **Redirect URI** :
  - Local : `http://rallly.localhost/api/auth/callback/oidc`
  - VM : `http://rallly.10.2.192.7.nip.io:8081/api/auth/callback/oidc` (réécrit par Traefik vers `/api/better-auth/oauth2/callback/oidc`).
- **Point de découverte OIDC** :
  - Local : `http://auth.localhost/application/o/rallly/.well-known/openid-configuration`
  - VM : `http://auth.10.2.192.7.nip.io:8081/application/o/rallly/.well-known/openid-configuration`
- **Single Log-Out (SLO)** : la déconnexion depuis Rallly ferme la session locale et redirige vers l'endpoint de déconnexion Authentik.

### Flux d'invitation externe (Authentik + Mailpit)
1. Dans Authentik (`/if/admin/`), aller dans **Directory -> Invitations -> Create**.
2. Renseigner l'e-mail cible et la date d'expiration.
3. Récupérer l'e-mail capturé dans **Mailpit** (`http://mail.localhost` en local ou `http://mail.10.2.192.7.nip.io:8081` sur la VM) pour finaliser l'inscription.

---

## 3. Cycle de vie et persistance des comptes

Authentik et Rallly possèdent chacun leur propre base PostgreSQL. Les comptes sont synchronisés en deux temps :

| Étape | Emplacement en base | Volume Docker | Comportement |
|---|---|---|---|
| **1. Création du compte dans Authentik** | `authentik-postgresql` (`authentik_core_user` + groupes) | `authentik-db-data` | Le compte et son mot de passe existent uniquement dans Authentik. Rallly ne le connaît pas encore. |
| **2. Première connexion SSO sur Rallly** | `rallly-postgresql` (`users` et `accounts`) | `rallly-db-data` | Authentik renvoie le profil OIDC (`name`, `email`, `groups`). Better Auth crée automatiquement le compte dans Rallly avec le rôle issu du groupe Authentik. |
| **3. Reconnexions suivantes** | `rallly-postgresql` (`users.role`, `name`, `email`) | `rallly-db-data` | À chaque reconnexion OIDC, `apps/web/src/lib/auth.ts` resynchronise le rôle en base depuis `profile.groups`. |

Les comptes survivent aux redémarrages et aux redéploiements de `rallly-web` (tant que les volumes ne sont pas supprimés), mais ils ne sont pas stockés dans Git : sur une instance vierge, il faut exécuter le seeder ou créer les comptes dans Authentik.

---

## 4. Groupes Authentik, rôles Rallly et matrice des permissions

L'authentification sur l'application `Rallly` dans Authentik reste ouverte aux **Organisateurs** et aux **Participants** afin que les participants puissent s'identifier pour voter (Feature 1). Les autorisations fonctionnelles sont appliquées par Rallly (`apps/web/src/lib/oidc-roles.ts`) dès que les variables `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET` et `OIDC_DISCOVERY_URL` sont définies :

| Groupe Authentik | Rôle Rallly (`User.role`) | Profil affiché |
|---|---|---|
| `Organisateurs` ou `authentik Admins` | `admin` | **Organisateur** |
| `Participants` ou aucun groupe | `user` | **Participant** |

> Lorsque OIDC n'est pas configuré (CI ou dev local sans Authentik), le comportement natif de Rallly reste actif pour préserver la compatibilité des tests.

### Matrice des accès (OIDC actif)

| Fonctionnalité | Organisateur | Participant | Non authentifié |
|---|---|---|---|
| Connexion SSO Authentik | Autorisé | Autorisé | Redirigé vers Authentik |
| Voter sur un lien `/invite/[id]` | Autorisé (identité certifiée) | Autorisé (identité certifiée) | Bloqué (connexion OAuth requise) |
| Créer un sondage (`/new`, `trpc.polls.make`) | Autorisé | Refusé (`FORBIDDEN` + écran dédié) | Redirigé vers `/login` |
| Éditer, partager, inviter, clôturer ou supprimer un sondage | Autorisé (sur ses sondages / son espace) | Refusé | Refusé |
| Gérer les membres d'un espace (`/members`) | Autorisé | Redirigé vers `/` | Redirigé vers `/login` |
| Panneau de contrôle (`/control-panel`) | Autorisé | Refusé | Redirigé vers `/login` |
| Auto-promotion (`/admin-setup`) | Désactivée (gérée par Authentik) | Refusé (`FORBIDDEN`) | Redirigé vers `/login` |

---

## 5. Seeder de comptes de base (`scripts/seed-authentik-users.sh`)

Le script `scripts/seed-authentik-users.sh` crée les groupes et comptes de base dans Authentik de manière **idempotente** : un compte existant n'est jamais écrasé (son mot de passe est conservé) et est simplement rattaché au groupe attendu si nécessaire.

### Comptes provisionnés par défaut

| Profil | Username | E-mail | Mot de passe par défaut | Groupe Authentik |
|---|---|---|---|---|
| Organisateur | `organisateur-rallly` | `organisateur-rallly@ynov.com` | `OrganisateurRallly2026!` | `Organisateurs` |
| Participant | `participant-rallly` | `participant-rallly@ynov.com` | `ParticipantRallly2026!` | `Participants` |

Les mots de passe sont surchargeables via `ORGANISATEUR_PASSWORD` et `PARTICIPANT_PASSWORD`.

### Exécution locale

```bash
./scripts/seed-authentik-users.sh
# Avec suppression des PolicyBindings restrictifs sur l'application Rallly dans Authentik :
./scripts/seed-authentik-users.sh --open-rallly-auth
```

### Exécution automatique sur la VM (CI/CD)

Le job `deploy` de `.github/workflows/docker-image.yml` exécute automatiquement le seeder après la mise à jour de `rallly-web` sur `main` :

```bash
COMPOSE_CMD="sudo -n /opt/RalllyDevDocker/deploy-vm.sh" bash ./scripts/seed-authentik-users.sh --open-rallly-auth
```

Les mots de passe par défaut peuvent être surchargés en production via les secrets GitHub `AUTHENTIK_ORGANISATEUR_PASSWORD` et `AUTHENTIK_PARTICIPANT_PASSWORD`.

### Exécution manuelle de secours sur la VM

```bash
COMPOSE_CMD="sudo -n /opt/RalllyDevDocker/deploy-vm.sh" bash ./scripts/seed-authentik-users.sh --open-rallly-auth
```

### Création manuelle via l'interface Authentik
1. Ouvrir `/if/admin/` -> **Directory -> Users -> Create** (`Username`, `Name`, `Email`).
2. Ouvrir le compte -> **Set password**.
3. Aller dans **Directory -> Groups**, ouvrir `Organisateurs` ou `Participants` -> **Users -> Add existing user**.
4. Vérifier dans **Applications -> Applications -> Rallly -> Policy / Group / User Bindings** qu'aucune règle ne bloque l'authentification des `Participants`.
