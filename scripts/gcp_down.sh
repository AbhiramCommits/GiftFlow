#!/usr/bin/env bash
# Delete the whole Google Cloud project, which stops everything in it from costing money.
# Google keeps a deleted project for 30 days, in case you want it back.
# usage: PROJECT_ID=... scripts/gcp_down.sh
set -euo pipefail
: "${PROJECT_ID:?set the project to delete}"
gcloud billing projects unlink "$PROJECT_ID" > /dev/null
gcloud projects delete "$PROJECT_ID" --quiet
gcloud projects describe "$PROJECT_ID" --format 'value(projectId, lifecycleState)'
