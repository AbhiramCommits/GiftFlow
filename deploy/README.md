# GiftFlow on Google Cloud

This runbook provisions and deploys GiftFlow:

- **Web app** (`packages/web`) → Firebase Hosting
- **API** (`packages/api`) → Cloud Run (container)
- **Data/Auth** → Cloud Firestore + Firebase Auth
- **Agent** runs inside the API container (`packages/agent`), `GIFTFLOW_MODEL=stub` by default

## Quick way

Create an empty project with billing, add Firebase to it once at https://console.firebase.google.com, and then:

```bash
export PROJECT_ID=your-gcp-project
scripts/gcp_up.sh      # everything below, then the end-to-end test against the live site
scripts/gcp_down.sh    # deletes the whole project
```

## By hand

All commands assume `PROJECT_ID`, `REGION` and `SERVICE` are set. Everything below is copy-pasteable top to bottom.

```bash
export PROJECT_ID=your-gcp-project
export REGION=us-central1
export SERVICE=giftflow-api
export REPO=giftflow
export RUNTIME_SA=giftflow-run@${PROJECT_ID}.iam.gserviceaccount.com
gcloud config set project "$PROJECT_ID"
```

## 1. Enable APIs

```bash
gcloud services enable \
  run.googleapis.com \
  cloudbuild.googleapis.com \
  artifactregistry.googleapis.com \
  firestore.googleapis.com \
  firebase.googleapis.com \
  secretmanager.googleapis.com
```

## 2. Create the Artifact Registry repository

```bash
gcloud artifacts repositories create "$REPO" \
  --repository-format=docker \
  --location="$REGION" \
  --description="GiftFlow container images"
gcloud auth configure-docker "${REGION}-docker.pkg.dev"
```

## 3. Create the runtime service account and grant Firestore access

```bash
gcloud iam service-accounts create "${RUNTIME_SA%@*}" \
  --display-name="GiftFlow Cloud Run runtime"

# Firestore access for the API's server-side SDK.
gcloud projects add-iam-policy-binding "$PROJECT_ID" \
  --member="serviceAccount:${RUNTIME_SA}" \
  --role="roles/datastore.user"

# Allow Cloud Run to read secrets.
gcloud projects add-iam-policy-binding "$PROJECT_ID" \
  --member="serviceAccount:${RUNTIME_SA}" \
  --role="roles/secretmanager.secretAccessor"
```

## 4. Store the OpenAI key in Secret Manager

Only needed if you run the agent against the real LLM (`GIFTFLOW_MODEL=openai`). The API defaults to the deterministic stub.

```bash
printf '%s' "sk-your-openai-key" | gcloud secrets create openai-api-key \
  --replication-policy=automatic --data-file=-
# To rotate later:
# printf '%s' "sk-new-key" | gcloud secrets versions add openai-api-key --data-file=-
```

## 5. Provision Firestore and deploy security rules + indexes

```bash
gcloud firestore databases create --location="$REGION" || true

# Rules + indexes are deployed together with hosting via Cloud Build, or now:
firebase deploy --project "$PROJECT_ID" --only firestore:rules,firestore:indexes
```

## 6. Enable Firebase Auth (email/password) and Hosting

```bash
# Add a web app to the Firebase project and print its config.
firebase apps:create WEB "GiftFlow Web" --project "$PROJECT_ID"
firebase apps:sdkconfig WEB --project "$PROJECT_ID"
```

Copy the printed values into `packages/web/.env.production` as the `VITE_FIREBASE_*` variables, and set `VITE_API_BASE_URL` to the Cloud Run URL from step 7 (or leave empty and use relative `/api` rewrites through Hosting).

## 7. Build and deploy the API to Cloud Run

### Option A — direct (fastest)

```bash
IMAGE="${REGION}-docker.pkg.dev/${PROJECT_ID}/${REPO}/${SERVICE}:latest"
docker build --platform linux/amd64 -f packages/api/Dockerfile -t "$IMAGE" .
docker push "$IMAGE"

gcloud run deploy "$SERVICE" \
  --image "${REGION}-docker.pkg.dev/${PROJECT_ID}/${REPO}/${SERVICE}:latest" \
  --region "$REGION" \
  --platform managed \
  --allow-unauthenticated \
  --service-account "$RUNTIME_SA" \
  --min-instances 0 --max-instances 5 \
  --concurrency 80 --cpu 1 --memory 512Mi \
  --set-env-vars "FIREBASE_PROJECT_ID=${PROJECT_ID},GIFTFLOW_MODEL=stub"
```

For a real model, set `GIFTFLOW_MODEL=openai` and add `--set-secrets "OPENAI_API_KEY=openai-api-key:latest"`.

### Option B — declarative service definition

Edit `deploy/cloudrun-service.yaml`, replacing `PROJECT_ID` and `REGION`, then:

```bash
gcloud run services replace deploy/cloudrun-service.yaml --region "$REGION"
gcloud run services add-iam-policy-binding "$SERVICE" \
  --region "$REGION" --member="allUsers" --role="roles/run.invoker"
```

### Option C — full pipeline (Cloud Build)

```bash
gcloud builds submit \
  --config cloudbuild.yaml \
  --substitutions "_REGION=${REGION},_SERVICE=${SERVICE},_REPO=${REPO},SHORT_SHA=$(git rev-parse --short HEAD)" \
  .
```

`cloudbuild.yaml` runs install → test → build → docker build → push → `gcloud run deploy` → `firebase deploy --only hosting,firestore:rules,firestore:indexes`.

## 8. Point Hosting at the API

`firebase.json` rewrites `/api/**` to the `giftflow-api` Cloud Run service and everything else to the SPA. Deploy hosting:

```bash
npm run build --workspace @giftflow/web
firebase deploy --project "$PROJECT_ID" --only hosting
```

## 9. Verify

Run the end-to-end smoke test against the live site. It creates throwaway `smoke-…@example.com` customers:

```bash
API_URL=https://your-site.web.app FIREBASE_API_KEY=your-web-api-key FIREBASE_PROJECT_ID="$PROJECT_ID" npm run smoke
```


Cloud Run keeps `/healthz` for itself, so use the address under `/api`:

```bash
API_URL=$(gcloud run services describe "$SERVICE" --region "$REGION" --format='value(status.url)')
curl -s "${API_URL}/api/healthz"
# {"status":"ok","version":"1.0.0","uptimeSec":...}

# List Hosting sites and the deployed release
firebase hosting:sites:list --project "$PROJECT_ID"
```

## Structured logging in Cloud Logging

The API emits one JSON object per request with `severity` (`DEBUG`/`INFO`/`WARNING`/`ERROR`/`CRITICAL`) mapped from pino levels, plus `message`, `requestId`, `route`, `method`, `statusCode`, `latencyMs`, `uid`, and (when Cloud Run supplies `X-Cloud-Trace-Context`) `logging.googleapis.com/trace`.

Example log-filter queries:

```
# All API request logs
resource.type="cloud_run_revision"
resource.labels.service_name="giftflow-api"
jsonPayload.message=~"^request\."

# Only failures
resource.type="cloud_run_revision"
resource.labels.service_name="giftflow-api"
severity>=WARNING

# Slow requests
resource.type="cloud_run_revision"
resource.labels.service_name="giftflow-api"
jsonPayload.latencyMs>500

# Single request by id (find the id in a bug report)
resource.type="cloud_run_revision"
jsonPayload.requestId="<requestId>"
```

Because logs carry `logging.googleapis.com/trace`, opening a trace in Cloud Trace shows the correlated log lines.

## Local container check

```bash
docker build -f packages/api/Dockerfile -t giftflow-api:local .
docker run --rm -p 8080:8080 -e GIFTFLOW_MODEL=stub giftflow-api:local
curl -s http://localhost:8080/healthz
```

## Cleanup

```bash
gcloud run services delete "$SERVICE" --region "$REGION" --quiet
gcloud artifacts repositories delete "$REPO" --location "$REGION" --quiet
gcloud secrets delete openai-api-key --quiet
```
