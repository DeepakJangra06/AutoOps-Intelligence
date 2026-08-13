# Security

## Principles

1. No secrets in source control — use `.env` / secret managers only.
2. Backend is the trust boundary for GitHub, AWS, Kubernetes, and Docker credentials.
3. Frontend never receives privileged cloud or VCS tokens.
4. Validate and sanitize all external input (HTTP bodies, query params, webhook payloads).
5. Short-lived JWTs; hashed passwords (argon2 or bcrypt).
6. Least-privilege IAM and Kubernetes RBAC.
7. Structured logging without secret redaction failures (deny-list tokens, passwords, Authorization headers).

## Secret inventory

| Secret | Where used | Storage |
|---|---|---|
| `DATABASE_URL` / DB password | Backend, Compose | Env / Secrets Manager |
| `JWT_*_SECRET` | Backend | Env / Secrets Manager |
| `GITHUB_TOKEN` / App private key | Backend | Env / Secrets Manager |
| AWS credentials | Backend / CI (OIDC preferred) | IAM role / OIDC |
| Docker registry credentials | CI / cluster | CI secrets / pull secrets |
| Grafana admin password | Monitoring stack | Env / Secrets Manager |

## Threat notes (to deepen per phase)

- Token leakage via logs or error payloads
- SSRF via user-supplied repo URLs (validate host = github.com)
- Prompt/injection N/A for v1 ML (tabular features only)
- Privilege escalation in healing actions (require policy + audit trail)
