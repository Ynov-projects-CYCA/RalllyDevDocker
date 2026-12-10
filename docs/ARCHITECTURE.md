# Architecture Technique

## 1. Vue d'ensemble

Le projet orchestre une suite applicative multi-services conteneurisée basée sur **Rallly v4** (Next.js / Prisma / tRPC) et **Authentik** (Identity Provider OIDC) :

- **Reverse Proxy** : Traefik v3 (point d'entrée HTTP/HTTPS unique).
- **Identity Provider (IdP)** : Authentik v2024.8 (serveur web + worker asynchrone).
- **Application Web** : Rallly v4 (image construite depuis `apps/web/Dockerfile` avec `SELF_HOSTED=true`, publiée sur GHCR pour la VM).
- **Bases de données et cache** : deux instances PostgreSQL 16 strictement isolées (une pour Rallly, une pour Authentik) et une instance Redis 7 dédiée à Authentik.
- **Serveur SMTP de laboratoire** : Mailpit (capture de tous les e-mails d'invitation et d'authentification sans envoi externe).

---

## 2. Diagramme des flux et réseaux

```text
[ Navigateur Client ]
       |
       v (Local : 80 / 443 | VM : 8081)
+------------------------------------------------------------------------+
|                        Traefik v3 (Reverse Proxy)                      |
+------+----------------------------+----------------------------+-------+
       | rallly.*                   | auth.*                     | mail.*
       v                            v                            v
+--------------+             +--------------+             +--------------+
|  rallly-web  |             |  authentik   |             |   mailpit    |
|  (Next.js)   |<----------->|  (serveur)   |             | (Web :8025)  |
+------+-------+    OIDC     +------+-------+             +--------------+
       |                            |                            ^
       |                            | (app-net)                  | SMTP (:1025)
       |                            +----------------------------+
       | (rallly-internal-net)      | (authentik-internal-net)   |
       v                            v                            |
+--------------+             +--------------+                    |
|    rallly    |             |  authentik   |                    |
|  postgresql  |             |  postgresql  |                    |
+--------------+             +--------------+                    |
                                    |                            |
                                    v                            |
                             +--------------+                    |
                             |  authentik   |                    |
                             |    redis     |                    |
                             +--------------+                    |
                                    ^                            |
                                    | Taches asynchrones         |
                             +------+-------+                    |
                             |  authentik   |--------------------+
                             |   (worker)   |
                             +--------------+
```

---

## 3. Matrice des services, ports et domaines

| Service | Port interne | Domaine local (`docker-compose.yml`) | Domaine VM (`compose.vm.yml`, port 8081) | Rôle |
|---|---|---|---|---|
| **Traefik** | 80, 443, 8080 | `localhost:80` / `localhost:8080` (dashboard) | `10.2.192.7:8081` (ports 80/443 réservés à Filrouge) | Point d'entrée unique |
| **rallly-web** | 3000 | `http://rallly.localhost` | `http://rallly.10.2.192.7.nip.io:8081` | Application de sondage |
| **authentik-server** | 9000 | `http://auth.localhost` | `http://auth.10.2.192.7.nip.io:8081` | Portail SSO / OIDC |
| **authentik-worker** | - | Aucun | Aucun | Tâches asynchrones Authentik |
| **mailpit** | 8025 (Web), 1025 (SMTP) | `http://mail.localhost` | `http://mail.10.2.192.7.nip.io:8081` | Capture et visualisation SMTP |
| **rallly-postgresql** | 5432 | `5450` (dev local uniquement) | Non exposé sur l'hôte | Base de données Rallly |
| **authentik-postgresql** | 5432 | Non exposé | Non exposé | Base de données Authentik |
| **authentik-redis** | 6379 | Non exposé | Non exposé | Cache et file Authentik |

---

## 4. Cloisonnement réseau

La stack définit quatre réseaux Docker distincts (`docker-compose.yml`) :

1. **`traefik-net`** : relie Traefik aux interfaces web exposées (`rallly-web`, `authentik-server`, `mailpit`).
2. **`app-net`** : permet à `rallly-web` et `authentik` de communiquer avec `mailpit` (SMTP :1025) ainsi qu'entre eux pour les appels serveur OIDC.
3. **`authentik-internal-net`** (`internal: true`) : réseau privé sans accès sortant, réservé exclusivement à la communication entre Authentik (serveur + worker) et ses dépendances (`authentik-postgresql`, `authentik-redis`).
4. **`rallly-internal-net`** : réseau dédié entre `rallly-web` et `rallly-postgresql`.

---

## 5. Persistance des données

Les données stateful sont stockées dans des volumes nommés Docker :

| Volume | Service | Données stockées |
|---|---|---|
| `rallly-db-data` | `rallly-postgresql` | Utilisateurs Rallly synchronisés, espaces, sondages, votes, invitations, commentaires. |
| `authentik-db-data` | `authentik-postgresql` | Comptes Authentik, mots de passe, groupes (`Organisateurs`, `Participants`), configuration OIDC. |
| `authentik-redis-data` | `authentik-redis` | Cache et sessions Authentik. |
| `authentik-media` / `authentik-templates` | `authentik-server` / `worker` | Médias et templates personnalisés Authentik. |
| `traefik-acme` | `traefik` | Stockage certificats ACME. |

Pour un simple arrêt, utiliser `docker compose stop` (ou `deploy-vm.sh stop` sur la VM). Ne pas utiliser `docker compose down -v`, qui supprime les volumes et entraîne la perte des bases de données.
