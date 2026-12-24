#!/bin/bash
# Starts the built API against the emulators and runs the smoke test. Called by `npm run test:smoke`.
set -e
export GIFTFLOW_MODEL=stub FIREBASE_PROJECT_ID=giftflow-local PORT=8080 LOG_LEVEL=error
export FIRESTORE_EMULATOR_HOST=localhost:8088 FIREBASE_AUTH_EMULATOR_HOST=localhost:9099
node packages/api/dist/server.js &
api=$!
trap 'kill $api' EXIT
for _ in $(seq 50); do curl -sf localhost:8080/healthz > /dev/null && break; sleep 0.2; done
npm run -s smoke
