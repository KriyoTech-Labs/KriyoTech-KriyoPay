# Deployment Guide

This guide covers deploying KriyoConnect microservices to various environments.

## Table of Contents

- [Prerequisites](#prerequisites)
- [Environment Overview](#environment-overview)
- [Local Development](#local-development)
- [Staging Deployment](#staging-deployment)
- [Production Deployment](#production-deployment)
- [Rollback Procedures](#rollback-procedures)
- [Monitoring & Alerting](#monitoring--alerting)
- [Disaster Recovery](#disaster-recovery)

## Prerequisites

- Kubernetes cluster (EKS/GKE/AKS) v1.28+
- Helm v3.13+
- kubectl configured
- Docker Registry access (GHCR)
- Domain names configured
- SSL certificates (Let's Encrypt or custom)

## Environment Overview

| Environment | Purpose             | Kubernetes Namespace | Domain                     |
| ----------- | ------------------- | -------------------- | -------------------------- |
| Development | Local dev           | kriyo-dev            | *.dev.kriyoconnect.com     |
| Staging     | Integration testing | kriyo-staging        | *.staging.kriyoconnect.com |
| Production  | Live traffic        | kriyo-prod           | *.kriyoconnect.com         |

## Local Development

### Quick Start

```bash
# Start all services
make dev

# Or use docker-compose directly
docker compose -f infra/docker/docker-compose.yml up -d

# View logs
make dev-logs

# Stop
make dev-down
```

### Access Points

| Service       | URL                                 |
| ------------- | ----------------------------------- |
| Web App       | http://localhost:3000               |
| Admin Console | http://localhost:3002               |
| API Gateway   | http://localhost:8000               |
| Grafana       | http://localhost:3001 (admin/admin) |
| Prometheus    | http://localhost:9090               |
| Jaeger        | http://localhost:16686              |
| MinIO Console | http://localhost:9001               |
| Kafka UI      | http://localhost:8080               |

## Staging Deployment

### Prerequisites

- EKS cluster: `kriyo-staging`
- Namespace: `kriyo-staging`
- ArgoCD installed

### Deploy via ArgoCD (Recommended)

```bash
# ArgoCD automatically syncs from Git
# Just push to main branch
git push origin main
```

### Manual Deploy via Helm

```bash
# Configure kubectl
aws eks update-kubeconfig --name kriyo-staging --region us-east-1

# Add Helm repos
helm repo add prometheus-community https://prometheus-community.github.io/helm-charts
helm repo add grafana https://grafana.github.io/helm-charts
helm repo update

# Deploy platform
helm upgrade --install kriyoconnect-platform ./infra/kubernetes/helm/kriyoconnect \
  --namespace kriyo-staging \
  --create-namespace \
  -f ./infra/kubernetes/helm/kriyoconnect/values-dev.yaml \
  --set global.environment=staging \
  --wait --timeout 10m

# Verify deployment
kubectl get pods -n kriyo-staging
kubectl get ingress -n kriyo-staging
```

### Verify Deployment

```bash
# Check pod status
kubectl get pods -n kriyo-staging -w

# Check service health
kubectl exec -n kriyo-staging deploy/identity-service -- curl -f http://localhost:8000/health/live
kubectl exec -n kriyo-staging deploy/tenant-service -- curl -f http://localhost:8000/health/live

# Check ingress
kubectl get ingress -n kriyo-staging
```

## Production Deployment

### Prerequisites

- EKS cluster: `kriyo-prod` (multi-AZ)
- Namespace: `kriyo-prod`
- ArgoCD with production project
- SSL certificates configured
- Database: RDS PostgreSQL (Multi-AZ)
- Redis: ElastiCache (Cluster Mode)
- Kafka: MSK (Multi-AZ)
- Load Balancer: ALB with WAF

### Deploy via ArgoCD (Recommended)

```bash
# Tag a release
git tag v1.0.0
git push origin v1.0.0

# ArgoCD production project will pick up the tag
# Manual approval required in ArgoCD UI
```

### Manual Deploy via Helm

```bash
# Configure kubectl
aws eks update-kubeconfig --name kriyo-prod --region us-east-1

# Deploy with production values
helm upgrade --install kriyoconnect-prod ./infra/kubernetes/helm/kriyoconnect \
  --namespace kriyo-prod \
  --create-namespace \
  -f ./infra/kubernetes/helm/kriyoconnect/values-prod.yaml \
  --set global.environment=production \
  --wait --timeout 15m
```

### Blue-Green Deployment

```bash
# Deploy to green namespace
helm upgrade --install kriyoconnect-green ./infra/kubernetes/helm/kriyoconnect \
  --namespace kriyo-prod-green \
  --create-namespace \
  -f ./infra/kubernetes/helm/kriyoconnect/values-prod.yaml \
  --wait --timeout 15m

# Run smoke tests against green
# Switch ALB target group to green
# Monitor for 30 minutes
# Delete blue namespace
```

### Canary Deployment

```bash
# Use Flagger or Argo Rollouts for canary
# Configure canary analysis
# Gradually shift traffic: 10% -> 50% -> 100%
```

## Rollback Procedures

### Helm Rollback

```bash
# List releases
helm history kriyoconnect-prod -n kriyo-prod

# Rollback to previous version
helm rollback kriyoconnect-prod -n kriyo-prod

# Rollback to specific revision
helm rollback kriyoconnect-prod 5 -n kriyo-prod
```

### ArgoCD Rollback

```bash
# Via ArgoCD UI
# Applications -> kriyoconnect-prod -> History -> Rollback

# Via CLI
argocd app rollback kriyoconnect-prod 5
```

### Database Rollback

```bash
# If migration caused issues
helm rollback kriyoconnect-prod -n kriyo-prod

# Then run down migration
kubectl exec -n kriyo-prod deploy/identity-service -- alembic downgrade -1
```

## Monitoring & Alerting

### Key Dashboards

- **Platform Overview**: System health, latency, error rates
- **Business Metrics**: Invoices processed, trips completed
- **Infrastructure**: CPU, memory, disk, network
- **Kubernetes**: Pod status, HPA, resource usage

### Key Alerts

| Alert                   | Severity | Action             |
| ----------------------- | -------- | ------------------ |
| ServiceDown             | Critical | Page on-call       |
| HighErrorRate           | Critical | Investigate logs   |
| HighLatency             | Warning  | Check dependencies |
| DatabaseConnectionsHigh | Warning  | Scale DB           |
| KafkaConsumerLag        | Warning  | Scale consumers    |
| DiskSpaceLow            | Warning  | Clean up / expand  |

### Access Monitoring

```bash
# Port forward for local access
kubectl port-forward -n kriyo-monitoring svc/prometheus-grafana 3001:80
kubectl port-forward -n kriyo-monitoring svc/prometheus-kube-prometheus-prometheus 9090:9090
```

## Disaster Recovery

### Backup Strategy

| Component  | Frequency   | Retention |
| ---------- | ----------- | --------- |
| PostgreSQL | Daily + WAL | 30 days   |
| Redis      | Hourly RDB  | 7 days    |
| Kafka      | Daily       | 7 days    |
| MinIO      | Daily       | 30 days   |
| etcd       | Hourly      | 7 days    |

### Restore Procedures

#### Database Restore

```bash
# Find backup
aws s3 ls s3://kriyo-backups/postgres/

# Restore to new instance
pg_restore -h new-db-host -U postgres -d kriyo backup.dump
```

#### Full Cluster Restore

```bash
# Restore etcd
etcdctl snapshot restore backup.db

# Reinstall ArgoCD
argocd admin generate-manifests | kubectl apply -f -

# Applications will auto-sync
```

### RTO/RPO Targets

| Component         | RTO    | RPO      |
| ----------------- | ------ | -------- |
| Platform Services | 15 min | 1 hour   |
| Database          | 30 min | 1 hour   |
| Kafka             | 1 hour | 15 min   |
| Object Storage    | 1 hour | 24 hours |

## Security Checklist

- [ ] All secrets in Vault/Sealed Secrets
- [ ] mTLS enabled via Istio
- [ ] Network policies applied
- [ ] Pod security standards enforced
- [ ] Image scanning enabled
- [ ] RBAC least privilege
- [ ] Audit logging enabled
- [ ] WAF rules configured

## Performance Tuning

### Database

- Connection pooling: PgBouncer
- Read replicas for reporting
- Partition large tables
- Optimize indexes

### Kafka

- Increase partitions for high-throughput topics
- Tune `fetch.min.bytes` and `fetch.max.wait.ms`
- Monitor consumer lag

### Redis

- Use cluster mode for scaling
- Configure appropriate eviction policy
- Monitor memory fragmentation

### Kubernetes

- Set appropriate resource limits
- Configure HPA with custom metrics
- Use pod disruption budgets
- Enable cluster autoscaler
