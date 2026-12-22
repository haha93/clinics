# Deployment Design (Google Cloud and Kubernetes)

This is a design. The repository runs locally with Docker Compose; it has Dockerfiles for the API and worker, but no Kubernetes manifests or CI pipeline yet, and nothing has been deployed. The sections below describe how the same three deployables would run on Google Cloud, first with Cloud Run (recommended to start) and then on Kubernetes (GKE).

## What gets deployed

| Deployable | Built from | Runs as |
|---|---|---|
| `clinic-web` | `frontend` (`vite build`) | Static files, no server |
| `clinic-api` | `backend/api` (`nest build`) | HTTP container, port 4000: `/graphql` and `/healthz` |
| `clinic-worker` | `backend/worker` (`tsc`) | Long-running container, no inbound traffic |
| Keycloak | Official `quay.io/keycloak/keycloak` image, realm config | HTTP container |

Managed services: MongoDB Atlas, Pub/Sub, Cloud SQL for PostgreSQL (Keycloak's database), Secret Manager, Artifact Registry, Cloud Logging and Monitoring.

## Target architecture on Google Cloud

```mermaid
flowchart TB
  user(["Staff browser"])
  dns["Cloud DNS<br/>app.clinic.example, api..., auth..."]
  lb["External HTTPS Load Balancer<br/>managed TLS certs, Cloud Armor (WAF, rate limits)"]

  subgraph region["One region, e.g. asia-south1 (Mumbai)"]
    gcs["Cloud Storage bucket<br/>+ Cloud CDN: React build"]
    api["clinic-api<br/>Cloud Run (always-on CPU, min 1, autoscaled)"]
    worker["clinic-worker<br/>Cloud Run (always-on CPU, min 1)"]
    kc["Keycloak<br/>Cloud Run (min 1) or GKE"]
    sql[("Cloud SQL Postgres<br/>HA, private IP")]
    ps[["Pub/Sub<br/>appointment-events + dead letter"]]
    sm["Secret Manager"]
    ar["Artifact Registry<br/>container images"]
    log["Cloud Logging, Monitoring,<br/>Error Reporting, alerts"]
  end

  atlas[("MongoDB Atlas M10+<br/>3-node replica set, same region,<br/>Private Service Connect")]

  user --> dns --> lb
  lb -- "/ (static)" --> gcs
  lb -- "api host" --> api
  lb -- "auth host" --> kc
  api --> atlas
  api -. publish .-> ps
  ps -. pull .-> worker
  worker --> atlas
  api -- "JWKS, Admin API" --> kc
  kc --> sql
  sm -.-> api & worker & kc
  ar -.-> api & worker & kc
  api & worker & kc -.-> log
```

Choices:

- **Region** `asia-south1` (Mumbai), because the clinic's time zone is IST and patient data should stay in-country. Atlas runs in the same GCP region so database calls stay low-latency and private.
- **Web on Cloud Storage + Cloud CDN.** The app is static after the build, so it needs no server. Hashed asset file names are cached for a year; `index.html` is served with `Cache-Control: no-cache` so a new release is picked up at once.
- **API and worker on Cloud Run.** No cluster to run, scale to load, revisions with traffic splitting for rollback. GKE (below) is the alternative once there are more services or a platform team. **Both need always-on CPU** (instance-based billing). The API runs the outbox relay in the background, and with request-based billing Cloud Run gives it almost no CPU between requests. Events would then wait in the outbox until the next request.
- **Keycloak** in production mode (`kc.sh start --optimized`) on Cloud Run with min instances 1, or as a StatefulSet on GKE when it needs more than one node (Keycloak's clustered cache needs pod-to-pod networking, which GKE gives more easily). Its data is in Cloud SQL Postgres with high availability.
- **Private networking.** A VPC with Serverless VPC Access (or Direct VPC egress) from Cloud Run to Cloud SQL's private IP and Atlas's Private Service Connect endpoint. Nothing in the data tier has a public IP.

## Containerization

Each Node app has a multi-stage Dockerfile: [`backend/api/Dockerfile`](../backend/api/Dockerfile) and [`backend/worker/Dockerfile`](../backend/worker/Dockerfile). Both are built from the repository root, because they need the shared `backend/contracts` package:

```bash
docker build --platform linux/amd64 -f backend/api/Dockerfile -t clinic-api .
```

Cloud Run needs `linux/amd64` images, so the flag matters when building on an Apple silicon Mac.

1. **Build stage** (`node:24-slim`): installs from the lockfile, builds the contracts and then the app, and uses `pnpm deploy` to collect that app with its production dependencies only.
2. **Runtime stage** (`distroless/nodejs24-debian13:nonroot`): receives only `dist`, `node_modules` and `package.json`.

`.dockerignore` lists what may enter the build, so `.env` and anything else in the folder stays out.

The web app has no image. Its build is static files served from Cloud Storage, so a web server container would be one more thing to run and patch.

Rules:

- **Small, non-root images.** Distroless runtime, production dependencies only, and a non-root user. Neither app writes to disk, so both run with a read-only root filesystem.
- **One image, every environment.** No configuration is baked in. The image is tagged with the git commit SHA and promoted from staging to production unchanged.
- **Configuration from the environment, not a file.** The `start` scripts today read `../../.env`; in the container, the platform supplies the variables, so the image runs plain `node dist/main.js`.
- **Graceful shutdown.** Both apps already handle `SIGTERM`: the API's `enableShutdownHooks` stops the outbox relay and waits for an in-flight publish; the worker closes its subscription before closing MongoDB. The termination grace period should be at least 30 seconds.
- **The web build** runs `vite build` in CI and uploads `dist/` to the bucket. `VITE_*` values are read at build time, so either build once per environment, or (better, to keep one artifact) have the app read a small `config.json` that each environment's bucket serves.
- **Scanning.** Artifact Registry vulnerability scanning on push; the pipeline fails on critical findings.

## Configuration

Twelve-factor: everything that differs between environments is an environment variable, and `backend/api/src/config.ts` refuses to start if a required one is missing or invalid (for example an unknown `CLINIC_TIMEZONE`).

| Variable | Kind | Used by |
|---|---|---|
| `CLINIC_TIMEZONE`, `BOOKING_WINDOW_DAYS`, `OUTBOX_POLL_MS` | plain config | API (worker reads `CLINIC_TIMEZONE`) |
| `AUTH_ISSUER`, `AUTH_JWKS_URI`, `AUTH_AUDIENCE` | plain config | API |
| `KEYCLOAK_URL`, `KEYCLOAK_REALM`, `KEYCLOAK_STAFF_CLIENT_ID` | plain config | API |
| `PUBSUB_PROJECT_ID` | plain config | API, worker |
| `API_PORT` (Cloud Run sets `PORT`), `WEB_ORIGIN` | plain config | API |
| `MONGODB_URI` | **secret** (holds credentials) | API, worker (different users) |
| `KEYCLOAK_STAFF_CLIENT_SECRET` | **secret** | API |
| `PUBSUB_EMULATOR_HOST` | local only; must be unset in the cloud | |

- On **Cloud Run**, plain values are set on the service (from a checked-in `service.yaml` per environment) and secrets are references to Secret Manager versions.
- On **GKE**, plain values go in a ConfigMap and secrets come from Secret Manager through the Secret Manager CSI driver or External Secrets Operator. Pods use Workload Identity; there are no service-account key files.
- Environments: `dev`, `staging`, `prod`, each its own GCP project, Atlas project and Keycloak realm configuration.

Note: on Cloud Run the API must listen on `$PORT`. `main.ts` reads `API_PORT`, so either set `API_PORT=8080` to match, or change `main.ts` to prefer `PORT`.

## Health checks

| Service | Check | Today | Proposed |
|---|---|---|---|
| API, readiness | `GET /healthz` | Exists. Pings MongoDB; `200 {status: "ok"}` or `503`. | Use as the readiness / startup probe, so a replica that cannot reach MongoDB gets no traffic. |
| API, liveness | `GET /healthz/live` | Not built. | A check that only proves the process answers, without MongoDB. Using the MongoDB ping for liveness would make Kubernetes restart every replica during a database blip, which helps nobody. |
| Worker | `GET /healthz` on a small side port | Not built (the worker has no HTTP server). | Report healthy while the subscription is open and the last MongoDB call succeeded. Needed for a Kubernetes liveness probe and for Cloud Run, which expects a listening port on a service. Today the worker exits on a fatal subscription error, so the platform restarts it anyway. |
| Keycloak | `/health/ready`, `/health/live` on the management port 9000 | Enabled (`KC_HEALTH_ENABLED`) and used by Docker Compose. | Same endpoints as probes. |

Cloud Run uses the startup and liveness probes from the same endpoints.

## Scaling

| Part | How it scales | Notes |
|---|---|---|
| API | Horizontally. It is stateless: the token is checked per request and the JWKS cache is per process. | Cloud Run: always-on CPU, concurrency 80, min 1 instance (avoids cold starts at the front desk and keeps the outbox relay running), max 10 to protect Atlas connections. GKE: HPA on CPU (target 70%), 2 to 10 pods. |
| Outbox relay | Runs in every API replica. | Needs CPU between requests, so the API uses always-on CPU on Cloud Run. Safe because each event is claimed atomically. More replicas add publish throughput. If polling load on MongoDB matters at large scale, run the relay in one dedicated deployment instead. |
| Worker | Horizontally. Pub/Sub spreads messages across subscribers. | Scale on subscription backlog (`num_undelivered_messages`): KEDA's Pub/Sub scaler on GKE, or min 1 / max 3 on Cloud Run. The unique `eventId` index keeps parallel consumers correct. |
| MongoDB | Atlas vertical scaling (M10 → M30), auto-scaling storage; read-heavy lists can use secondary reads later. | The common list and filter queries are indexed. Patient name search is not, so it is the first query to improve (see [database design](database-design.md#patients-patient-module)). Sharding is far off; if it came, `doctorId` is the natural shard key for appointments, because the double-booking index starts with it. |
| Pub/Sub | Managed, no capacity to plan at clinic volumes. | |
| Keycloak | 1 instance is enough for one clinic; 2+ on GKE with its distributed cache for availability. | Token validation does not call Keycloak per request, so API load does not reach it. |
| Web | CDN. | |

Connection pools: each API or worker process keeps one MongoDB client (driver default pool of 100). With max 10 API instances that is well inside an M10's limit, and the pool size can be lowered with `maxPoolSize` in the URI.

## Logging, monitoring and alerts

- Containers log to stdout/stderr; Cloud Run and GKE ship that to **Cloud Logging** automatically.
- Today the API uses the NestJS logger (plain text) and the worker uses `console`. Proposed: switch both to structured JSON (for example `nestjs-pino`) with `severity`, a request ID and the trace context from the load balancer's `traceparent` header, so a booking can be followed from request to notification. `occurredAt`, `eventId` and `appointmentCode` go in every event log line.
- Unexpected errors are already logged with stacks and hidden from clients; **Error Reporting** groups them.
- No personal data in logs: log codes and IDs, not names, emails or phone numbers.
- Metrics and alerts in **Cloud Monitoring**:
  - API 5xx rate and p95 latency (from the load balancer).
  - Outbox health: count of `FAILED` events (> 0 alerts) and age of the oldest `PENDING` event, exported as a log-based metric from the relay's warnings, or by a small scheduled check.
  - Pub/Sub: `oldest_unacked_message_age` on `notification-worker`, and any message in the dead-letter subscription.
  - Atlas alerts (connections, replication lag, disk), forwarded to the same channel.
  - Uptime check on `/healthz` and on the Keycloak login page.

## Rollback and release

**Pipeline** (Cloud Build or Bitbucket Pipelines): typecheck, lint, tests (with MongoDB in a service container), build images, push to Artifact Registry tagged with the commit SHA, deploy to staging, smoke test, then promote the same images to production with a manual approval.

**Cloud Run.** Each deploy creates an immutable revision. Deploy with `--no-traffic`, send 10% of traffic to the new revision, watch errors and latency, then move to 100%. **Rollback** is one command that moves traffic back to the previous revision (`gcloud run services update-traffic clinic-api --to-revisions=<previous>=100`); it takes seconds and needs no rebuild.

**GKE.** Rolling update with `maxUnavailable: 0`, `maxSurge: 1`, readiness gating every new pod. **Rollback** with `kubectl rollout undo deployment/clinic-api`, or by redeploying the previous image tag through the GitOps repository (Argo CD or Config Sync), which keeps git as the record of what runs.

**Web.** Upload the new build under a versioned prefix and switch `index.html` last. Rolling back means pointing `index.html` at the previous version. Old hashed assets stay in the bucket so open tabs keep working.

**Keeping rollback safe:**

- **Database changes are expand-then-contract.** MongoDB has no schema migrations, but documents still have a shape. A release may add fields and must read documents without them; removing or renaming a field happens only in a later release, once no running version needs it. Indexes are created at startup with `createIndexes`, which is idempotent; dropping an index is a separate, deliberate step.
- **Events are backward compatible** (see [event design](event-design.md#versioning)). The worker is released before the API whenever an event changes, so a rolled-back API still produces events the worker understands.
- **Keycloak realm changes** (clients, roles, mappers) are kept as code (the realm JSON, or Terraform's Keycloak provider) and applied before the API that needs them.

## Kubernetes design (GKE)

GKE Autopilot in the same region, so Google runs the nodes. Namespaces `clinic-staging` and `clinic-prod`. Workload Identity binds each Kubernetes service account to its Google service account.

| Object | clinic-api | clinic-worker | keycloak |
|---|---|---|---|
| Workload | Deployment, 2 to 10 replicas | Deployment, 1 to 3 replicas | StatefulSet, 2 replicas (or the Keycloak Operator) |
| Service | ClusterIP, port 80 → 4000 | none | ClusterIP + headless for clustering |
| Ingress | Gateway API (GKE Gateway) with managed certificate and Cloud Armor policy | none | same Gateway, `auth.` host |
| Scaling | HPA on CPU 70% | KEDA ScaledObject on Pub/Sub backlog | fixed |
| Disruption | PodDisruptionBudget `minAvailable: 1` | PDB `minAvailable: 1` | PDB `minAvailable: 1` |
| Config | ConfigMap `clinic-config` | same ConfigMap | ConfigMap |
| Secrets | `clinic-api-secrets` from Secret Manager | `clinic-worker-secrets` | `keycloak-secrets` |
| Probes | startup + readiness `/healthz`, liveness `/healthz/live` | liveness `/healthz` (side port) | `/health/ready`, `/health/live` on 9000 |
| Network policy | ingress from the Gateway only | no ingress | ingress from the Gateway and the API |

Sketch of the API Deployment:

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: clinic-api
  namespace: clinic-prod
spec:
  replicas: 2
  strategy:
    type: RollingUpdate
    rollingUpdate: { maxSurge: 1, maxUnavailable: 0 }
  selector:
    matchLabels: { app: clinic-api }
  template:
    metadata:
      labels: { app: clinic-api }
    spec:
      serviceAccountName: clinic-api          # Workload Identity → clinic-api@<project>.iam
      terminationGracePeriodSeconds: 30
      securityContext: { runAsNonRoot: true, seccompProfile: { type: RuntimeDefault } }
      containers:
        - name: api
          image: asia-south1-docker.pkg.dev/<project>/clinic/clinic-api:<git-sha>
          ports: [{ containerPort: 4000 }]
          envFrom:
            - configMapRef: { name: clinic-config }
            - secretRef: { name: clinic-api-secrets }   # MONGODB_URI, KEYCLOAK_STAFF_CLIENT_SECRET
          resources:
            requests: { cpu: 250m, memory: 256Mi }
            limits: { memory: 512Mi }
          startupProbe:
            httpGet: { path: /healthz, port: 4000 }
            periodSeconds: 5
            failureThreshold: 24
          readinessProbe:
            httpGet: { path: /healthz, port: 4000 }
            periodSeconds: 10
          livenessProbe:
            httpGet: { path: /healthz/live, port: 4000 }   # proposed endpoint
            periodSeconds: 20
          securityContext:
            allowPrivilegeEscalation: false
            readOnlyRootFilesystem: true
            capabilities: { drop: [ALL] }
---
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata: { name: clinic-api, namespace: clinic-prod }
spec:
  scaleTargetRef: { apiVersion: apps/v1, kind: Deployment, name: clinic-api }
  minReplicas: 2
  maxReplicas: 10
  metrics:
    - type: Resource
      resource: { name: cpu, target: { type: Utilization, averageUtilization: 70 } }
---
apiVersion: policy/v1
kind: PodDisruptionBudget
metadata: { name: clinic-api, namespace: clinic-prod }
spec:
  minAvailable: 1
  selector: { matchLabels: { app: clinic-api } }
```

The worker Deployment is the same shape without a Service or HPA, with a KEDA `ScaledObject` (trigger `gcp-pubsub`, subscription `notification-worker`, target backlog per replica of about 50).

## Cloud Run or GKE?

| | Cloud Run | GKE Autopilot |
|---|---|---|
| Effort to run | Lowest: no cluster, no manifests beyond `service.yaml` | Cluster, manifests, Gateway, KEDA, CSI driver |
| Fit for the API | Good, with always-on CPU and min 1 instance for the outbox relay | Very good |
| Fit for the worker | Needs always-on CPU and min 1 instance (or Cloud Run worker pools) because it uses streaming pull | Natural fit for a long-running consumer |
| Fit for Keycloak | Fine as a single instance; clustering is awkward | Better, with the Keycloak Operator |
| Rollback | Revision traffic split, seconds | Rollout undo or GitOps revert |
| Cost at clinic scale | Lower | Higher fixed cost |

**Recommendation:** start on Cloud Run for the API, worker and Keycloak, which is the least to operate for one clinic. Move to GKE when the system grows into several services, needs a clustered Keycloak, or the organization already runs GKE. The containers, configuration and probes above are the same on both, so the move is a change of manifests, not of code.

## Before the first real deployment

- Add a liveness endpoint for the API, and a health endpoint for the worker.
- Make the API listen on `PORT` when it is set.
- Production realm: real redirect URIs, no `clinic-local-cli`, MFA for admins.
- Create Pub/Sub topology with Terraform rather than at worker start, and give the worker only subscriber rights.
- Terraform for the project: VPC, Cloud Run services, Pub/Sub, Secret Manager, Cloud SQL, Atlas (MongoDB Atlas provider), DNS, load balancer.
