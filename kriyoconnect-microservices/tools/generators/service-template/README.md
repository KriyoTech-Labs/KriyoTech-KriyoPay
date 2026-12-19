# Service Template Generator

This template generates a new KriyoConnect microservice with all standard structure,
configuration, and boilerplate code.

## Usage

```bash
# Generate a new service
kriyoctl generate service \
  --name=my-new-service \
  --domain=finance \
  --description="Handles XYZ operations"

# Or using the template directly
cookiecutter tools/generators/service-template \
  --output-dir=services/
```

## Generated Structure

```
services/my-new-service/
├── pyproject.toml
├── Dockerfile
├── Dockerfile.migrate
├── Dockerfile.worker
├── .dockerignore
├── Makefile
├── README.md
├── src/
│   └── my_new_service/
│       ├── __init__.py
│       ├── main.py
│       ├── config.py
│       ├── database.py
│       ├── models/
│       │   ├── __init__.py
│       │   └── ...
│       ├── schemas/
│       │   ├── __init__.py
│       │   └── ...
│       ├── api/
│       │   ├── __init__.py
│       │   ├── v1/
│       │   │   ├── __init__.py
│       │   │   ├── ...
│       │   │   └── health.py
│       │   ├── dependencies.py
│       │   ├── middleware.py
│       │   └── exception_handlers.py
│       ├── services/
│       │   ├── __init__.py
│       │   └── ...
│       ├── repositories/
│       │   ├── __init__.py
│       │   └── ...
│       ├── events/
│       │   ├── __init__.py
│       │   ├── handlers.py
│       │   └── publishers.py
│       ├── tasks/
│       │   ├── __init__.py
│       │   └── ...
│       ├── integrations/
│       │   ├── __init__.py
│       │   └── ...
│       └── migrations/
│           ├── env.py
│           ├── script.py.mako
│           └── versions/
├── tests/
│   ├── unit/
│   ├── integration/
│   ├── contract/
│   ├── e2e/
│   ├── fixtures/
│   └── conftest.py
├── scripts/
│   ├── dev.sh
│   ├── test.sh
│   ├── lint.sh
│   ├── migrate.sh
│   └── seed.sh
├── .github/
│   └── workflows/
│       ├── ci.yaml
│       ├── cd.yaml
│       ├── dependency-review.yaml
│       └── security-scan.yaml
└── helm/
    └── my-new-service/
        ├── Chart.yaml
        ├── values.yaml
        ├── values-dev.yaml
        ├── values-prod.yaml
        └── templates/
            ├── deployment.yaml
            ├── service.yaml
            ├── ingress.yaml
            ├── hpa.yaml
            ├── servicemonitor.yaml
            ├── configmap.yaml
            ├── secret.yaml
            └── pdb.yaml
```

## Template Variables

| Variable              | Description                             | Default     |
| --------------------- | --------------------------------------- | ----------- |
| `service_name`        | Service name (kebab-case)               | -           |
| `service_domain`      | Domain (finance, fleet, identity, etc.) | -           |
| `service_description` | Short description                       | -           |
| `service_port`        | HTTP port                               | 8000        |
| `python_version`      | Python version                          | 3.12        |
| `author`              | Author name                             | -           |
| `license`             | License                                 | Proprietary |

## Post-Generation Steps

1. **Update domain models** in `src/my_new_service/models/`
2. **Define API schemas** in `src/my_new_service/schemas/`
3. **Implement business logic** in `src/my_new_service/services/`
4. **Add database migrations** in `src/my_new_service/migrations/versions/`
5. **Write tests** in `tests/`
6. **Configure Helm values** in `helm/my-new-service/values.yaml`
7. **Add service to docker-compose.yml** for local development
8. **Register routes in Kong** (`platform/api-gateway/kong/routes/`)
9. **Add to Kubernetes deployment** via ArgoCD
