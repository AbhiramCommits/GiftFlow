#!/usr/bin/env bash
# Deploy GiftFlow to its own Google Cloud project, then test the live site.
# usage: PROJECT_ID=... scripts/gcp_up.sh
# The project must exist, have billing, and have Firebase added once in the Firebase console.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
: "${PROJECT_ID:?set the project to deploy to}"
REGION=us-central1
run_sa="giftflow-run@${PROJECT_ID}.iam.gserviceaccount.com"
build_sa="giftflow-build@${PROJECT_ID}.iam.gserviceaccount.com"

api() { # method url [json]
  curl -sS --fail-with-body -X "$1" "$2" ${3:+-d "$3"} -H 'content-type: application/json' \
    -H "Authorization: Bearer $(gcloud auth print-access-token)" -H "x-goog-user-project: ${PROJECT_ID}"
}
field() { python3 -c 'import json,sys
d = json.load(sys.stdin)
for k in sys.argv[1].split("."): d = d[int(k)] if isinstance(d, list) else d.get(k, "") if d else ""
print(d)' "$1"; }

echo "== services"
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com \
  firestore.googleapis.com firebase.googleapis.com firebaserules.googleapis.com \
  firebasehosting.googleapis.com identitytoolkit.googleapis.com --project "$PROJECT_ID"
api GET "https://firebase.googleapis.com/v1beta1/projects/${PROJECT_ID}" > /dev/null ||
  { echo "Add Firebase to ${PROJECT_ID} at https://console.firebase.google.com first."; exit 1; }

echo "== database, image storage and identities"
gcloud firestore databases describe --project "$PROJECT_ID" > /dev/null 2>&1 ||
  gcloud firestore databases create --location "$REGION" --project "$PROJECT_ID" --quiet > /dev/null
gcloud artifacts repositories describe giftflow --location "$REGION" --project "$PROJECT_ID" > /dev/null 2>&1 ||
  gcloud artifacts repositories create giftflow --repository-format docker --location "$REGION" --project "$PROJECT_ID"
for sa in "$run_sa" "$build_sa"; do
  gcloud iam service-accounts describe "$sa" --project "$PROJECT_ID" > /dev/null 2>&1 ||
    gcloud iam service-accounts create "${sa%@*}" --project "$PROJECT_ID"
done
grant() {
  for _ in 1 2 3 4 5 6; do # a new identity takes a moment to exist everywhere
    gcloud projects add-iam-policy-binding "$PROJECT_ID" --member "serviceAccount:$1" --role "$2" \
      --condition None > /dev/null 2>&1 && return
    sleep 5
  done
  echo "could not grant $2"; exit 1
}
grant "$run_sa" roles/datastore.user
for role in artifactregistry.writer run.admin iam.serviceAccountUser logging.logWriter storage.objectViewer \
  firebasehosting.admin firebaserules.admin datastore.indexAdmin serviceusage.serviceUsageConsumer firebase.viewer; do
  grant "$build_sa" "roles/$role"
done

echo "== sign-in with email and password"
api POST "https://identitytoolkit.googleapis.com/v2/projects/${PROJECT_ID}/identityPlatform:initializeAuth" '{}' \
  > /dev/null 2>&1 || true # fails when it is already on
api PATCH "https://identitytoolkit.googleapis.com/admin/v2/projects/${PROJECT_ID}/config?updateMask=signIn.email" \
  '{"signIn":{"email":{"enabled":true,"passwordRequired":true}}}' > /dev/null

echo "== web app"
apps="https://firebase.googleapis.com/v1beta1/projects/${PROJECT_ID}/webApps"
if [ -z "$(api GET "$apps" | field apps.0.appId)" ]; then
  api POST "$apps" '{"displayName":"GiftFlow Web"}' > /dev/null
  for _ in $(seq 20); do [ -n "$(api GET "$apps" | field apps.0.appId)" ] && break; sleep 2; done
fi
app_id="$(api GET "$apps" | field apps.0.appId)"
key="$(api GET "$apps/$app_id/config" | field apiKey)"
cat > packages/web/.env.production <<ENV
VITE_API_BASE_URL=
VITE_FIREBASE_API_KEY=$key
VITE_FIREBASE_AUTH_DOMAIN=${PROJECT_ID}.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=${PROJECT_ID}
VITE_FIREBASE_APP_ID=$app_id
ENV

echo "== build and deploy"
gcloud builds submit . --project "$PROJECT_ID" --config cloudbuild.yaml \
  --service-account "projects/${PROJECT_ID}/serviceAccounts/${build_sa}" \
  --substitutions "SHORT_SHA=$(git rev-parse --short HEAD)"

echo "== indexes"
for _ in $(seq 60); do
  states="$(gcloud firestore indexes composite list --project "$PROJECT_ID" --format 'value(state)' | sort -u)"
  [ "$states" = READY ] && break
  sleep 10
done
API_URL="https://${PROJECT_ID}.web.app" FIREBASE_API_KEY="$key" FIREBASE_PROJECT_ID="$PROJECT_ID" npm run smoke
