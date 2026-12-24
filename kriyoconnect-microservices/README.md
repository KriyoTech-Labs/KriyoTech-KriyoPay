# KriyoConnect services (starter)

This folder is an early microservices scaffold. The service folders listed in older architecture docs have not been created yet, so the APIs, service generator, Helm charts, and deployment scripts are not a runnable application today.

## Start the local dependencies

You only need Docker Desktop with Docker Compose:

```powershell
docker compose up -d
```

This starts PostgreSQL on `localhost:5432` and Redis on `localhost:6379`. Stop them with:

```powershell
docker compose down
```

To remove the local database and cache data too, run `docker compose down -v`.

**Note**: The local dependencies startup now expects PostgreSQL and Redis to be available. If you're running the main KriyoConnect application alongside, ensure port conflicts are resolved (see `start-dev.ps1` port validation changes in the root README).

## What's here

- `platform/shared-kernel/`: shared Python packages, currently unused by runnable services.
- `tools/generators/service-template/`: an optional scaffold for creating a service.
- `infra/docker/docker-compose.yml`: the earlier full platform draft; it references service and monitoring folders that are not present yet.
- `infra/kubernetes/`: deployment draft for a later stage.

Keep new work small: add a service only when there is a real feature boundary that needs its own API or deployment. Until then, implement features in the main application.

```powershell
docker compose up -d
```

This starts PostgreSQL on `localhost:5432` and Redis on `localhost:6379`. Stop them with:

```powershell
docker compose down
```

To remove the local database and cache data too, run `docker compose down -v`.

## What's here

- `platform/shared-kernel/`: shared Python packages, currently unused by runnable services.
- `tools/generators/service-template/`: an optional scaffold for creating a service.
- `infra/docker/docker-compose.yml`: the earlier full platform draft; it references service and monitoring folders that are not present yet.
- `infra/kubernetes/`: deployment draft for a later stage.

Keep new work small: add a service only when there is a real feature boundary that needs its own API or deployment. Until then, implement features in the main application.
