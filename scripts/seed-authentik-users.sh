#!/usr/bin/env bash
set -euo pipefail

# Seeder idempotent des groupes et comptes de base dans Authentik.
# Ne modifie pas le mot de passe d'un compte deja existant.
#
# Variables optionnelles :
#   AUTHENTIK_CONTAINER    (defaut: authentik-server)
#   DOCKER_CMD             (defaut: docker, ex: "sudo docker")
#   COMPOSE_CMD            (optionnel, ex: "sudo -n /opt/RalllyDevDocker/deploy-vm.sh"
#                           ou "docker compose" ; prioritaire sur DOCKER_CMD)
#   ORGANISATEUR_PASSWORD  (defaut: OrganisateurRallly2026!)
#   PARTICIPANT_PASSWORD   (defaut: ParticipantRallly2026!)
#
# Option :
#   --open-rallly-auth     Supprime les PolicyBindings sur l'application Rallly
#                          dans Authentik afin que Organisateurs et Participants
#                          puissent tous s'authentifier (permissions gerees par Rallly).

AUTHENTIK_CONTAINER="${AUTHENTIK_CONTAINER:-authentik-server}"
DOCKER_CMD="${DOCKER_CMD:-docker}"
COMPOSE_CMD="${COMPOSE_CMD:-}"
OPEN_RALLLY_AUTH="false"

for arg in "$@"; do
  case "$arg" in
    --open-rallly-auth)
      OPEN_RALLLY_AUTH="true"
      ;;
    -h|--help)
      sed -n '3,19p' "$0"
      exit 0
      ;;
    *)
      echo "[ERREUR] Option inconnue : $arg" >&2
      exit 1
      ;;
  esac
done

ORGANISATEUR_USERNAME="${ORGANISATEUR_USERNAME:-organisateur-rallly}"
ORGANISATEUR_NAME="${ORGANISATEUR_NAME:-Organisateur Rallly}"
ORGANISATEUR_EMAIL="${ORGANISATEUR_EMAIL:-organisateur-rallly@ynov.com}"
ORGANISATEUR_PASSWORD="${ORGANISATEUR_PASSWORD:-OrganisateurRallly2026!}"

PARTICIPANT_USERNAME="${PARTICIPANT_USERNAME:-participant-rallly}"
PARTICIPANT_NAME="${PARTICIPANT_NAME:-Participant Rallly}"
PARTICIPANT_EMAIL="${PARTICIPANT_EMAIL:-participant-rallly@ynov.com}"
PARTICIPANT_PASSWORD="${PARTICIPANT_PASSWORD:-ParticipantRallly2026!}"

if [ -n "$COMPOSE_CMD" ]; then
  EXEC_PREFIX=($COMPOSE_CMD exec -T)
  if ! $COMPOSE_CMD ps --status running --services 2>/dev/null | grep -qx "$AUTHENTIK_CONTAINER"; then
    echo "[ERREUR] Le service Compose '$AUTHENTIK_CONTAINER' n'est pas demarre." >&2
    exit 1
  fi
else
  EXEC_PREFIX=($DOCKER_CMD exec -i)
  if ! $DOCKER_CMD inspect --format '{{.State.Running}}' "$AUTHENTIK_CONTAINER" 2>/dev/null | grep -q '^true$'; then
    echo "[ERREUR] Le conteneur '$AUTHENTIK_CONTAINER' n'est pas demarre." >&2
    exit 1
  fi
fi

echo "[INFO] Execution du seeder Authentik sur '$AUTHENTIK_CONTAINER'..."

"${EXEC_PREFIX[@]}" \
  -e SEED_ORG_USERNAME="$ORGANISATEUR_USERNAME" \
  -e SEED_ORG_NAME="$ORGANISATEUR_NAME" \
  -e SEED_ORG_EMAIL="$ORGANISATEUR_EMAIL" \
  -e SEED_ORG_PASSWORD="$ORGANISATEUR_PASSWORD" \
  -e SEED_PART_USERNAME="$PARTICIPANT_USERNAME" \
  -e SEED_PART_NAME="$PARTICIPANT_NAME" \
  -e SEED_PART_EMAIL="$PARTICIPANT_EMAIL" \
  -e SEED_PART_PASSWORD="$PARTICIPANT_PASSWORD" \
  -e SEED_OPEN_RALLLY_AUTH="$OPEN_RALLLY_AUTH" \
  "$AUTHENTIK_CONTAINER" ak shell <<'PYTHON'
import os
from django.db.models import Q
from authentik.core.models import Application, Group, User
from authentik.policies.models import PolicyBinding

org_group, org_group_created = Group.objects.get_or_create(name="Organisateurs")
part_group, part_group_created = Group.objects.get_or_create(name="Participants")

print(f"[GROUP] Organisateurs : {'cree' if org_group_created else 'deja existant'}")
print(f"[GROUP] Participants  : {'cree' if part_group_created else 'deja existant'}")

def ensure_user(username: str, name: str, email: str, password: str, group: Group) -> None:
    user = User.objects.filter(Q(email__iexact=email) | Q(username=username)).first()
    if user is None:
        user = User.objects.create(
            username=username,
            name=name,
            email=email,
            is_active=True,
        )
        user.set_password(password)
        user.save()
        group.users.add(user)
        print(f"[USER]  {email} ({username}) : cree et ajoute au groupe '{group.name}'")
    else:
        already_in_group = group.users.filter(pk=user.pk).exists()
        if not already_in_group:
            group.users.add(user)
            print(f"[USER]  {user.email} ({user.username}) : deja existant, ajoute au groupe '{group.name}' (mot de passe inchange)")
        else:
            print(f"[USER]  {user.email} ({user.username}) : deja existant dans '{group.name}' (aucune modification)")

ensure_user(
    os.environ["SEED_ORG_USERNAME"],
    os.environ["SEED_ORG_NAME"],
    os.environ["SEED_ORG_EMAIL"],
    os.environ["SEED_ORG_PASSWORD"],
    org_group,
)

ensure_user(
    os.environ["SEED_PART_USERNAME"],
    os.environ["SEED_PART_NAME"],
    os.environ["SEED_PART_EMAIL"],
    os.environ["SEED_PART_PASSWORD"],
    part_group,
)

app = Application.objects.filter(slug="rallly").first()
if app is not None:
    bindings = PolicyBinding.objects.filter(target=app)
    binding_count = bindings.count()
    if os.environ.get("SEED_OPEN_RALLLY_AUTH") == "true":
        if binding_count > 0:
            bindings.delete()
            print(f"[APP]   {binding_count} PolicyBinding(s) supprime(s) sur l'application 'rallly' (auth ouverte a tous les groupes)")
        else:
            print("[APP]   Aucun PolicyBinding sur l'application 'rallly' (auth deja ouverte)")
    elif binding_count > 0:
        print(f"[WARN]  {binding_count} PolicyBinding(s) actif(s) sur l'application 'rallly'. Relancer avec --open-rallly-auth si les Participants doivent se connecter.")
else:
    print("[INFO]  Application 'rallly' non trouvee dans Authentik (normal avant configuration du provider OIDC).")

PYTHON

echo "[OK] Seeder termine."
