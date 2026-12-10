# RalllyDevDocker

Variante conteneurisée et enrichie de **Rallly v4** réalisée dans le cadre du projet *Dev avec Docker* (M2 DEVFULLSTACK — Ynov).

Ce fichier est le **hub unique** à la racine du dépôt vers toute la documentation du projet, centralisée dans [`docs/`](docs/).

---

## Documentation

| Document | Contenu |
|---|---|
| [Architecture technique](docs/ARCHITECTURE.md) | Stack Docker multi-services (Traefik v3, Authentik, Rallly v4, PostgreSQL isolés, Redis, Mailpit), flux réseau, ports (local et VM) et volumes persistants. |
| [Sécurité, Authentik & Rôles](docs/SECURITY_AND_AUTH.md) | Cloisonnement réseau, secrets, configuration OIDC/SSO, cycle de vie des comptes Authentik/Rallly, mapping `Organisateurs` / `Participants`, matrice des permissions et utilisation du seeder. |
| [Fonctionnalités](docs/FEATURES.md) | Cahier des fonctionnalités développées (verrouillage OAuth du vote, rôles OIDC, masquage des réponses, prévention des votes passés, invitations nominatives par e-mail), scénarios de démo et tests. |
| [CI/CD et déploiement VM](docs/CI-CD.md) | Pipelines GitHub Actions (CI, publication GHCR, déploiement auto via runner `rallly-vm`), URLs VM, procédure manuelle et dépannage. |

---

## Démarrage rapide (local)

1. Démarrer l'ensemble de la stack :
   ```bash
   docker compose up -d --build
   ```
2. Provisionner les groupes (`Organisateurs`, `Participants`) et les comptes de base Authentik (`organisateur-rallly@ynov.com` et `participant-rallly@ynov.com`) :
   ```bash
   ./scripts/seed-authentik-users.sh --open-rallly-auth
   ```
3. Accéder aux interfaces :
   - **Rallly** : `http://rallly.localhost`
   - **Authentik** : `http://auth.localhost`
   - **Mailpit** : `http://mail.localhost`

---

## Accès environnement VM (réseau campus / VPN NetBird)

- **Rallly** : `http://rallly.10.2.192.7.nip.io:8081`
- **Authentik** : `http://auth.10.2.192.7.nip.io:8081`
- **Mailpit** : `http://mail.10.2.192.7.nip.io:8081`

Voir [docs/CI-CD.md](docs/CI-CD.md) pour le déploiement et [docs/SECURITY_AND_AUTH.md](docs/SECURITY_AND_AUTH.md) pour le seeding des comptes sur la VM.

---

## Licence

Basé sur [Rallly](https://rallly.co), distribué sous licence GNU Affero General Public License v3 ([LICENSE](LICENSE)).
