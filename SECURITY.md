# Security Policy

## Supported Versions

Security updates are applied to the latest state on the default branch (`master`).

## Reporting a Vulnerability

If you discover a security vulnerability in **OceanDelay AI**, please do **not** open a public GitHub issue. Instead, report it privately by emailing:

- **Contact**: `ahmedyassermoustaid@gmail.com`
- **Include**: A description of the vulnerability, steps to reproduce, affected files/endpoints, and any suggested remediation.

We will acknowledge receipt within 72 hours and work with you to validate and address the issue before public disclosure.

## Security Best Practices for Deployment

- **API Key Protection**: Set `OCEANDELAY_API_KEY` in production so `/predict` and `/explain` require the `X-API-Key` header.
- **Secret Management**: Never commit `.env` files, `OPENAI_API_KEY`, or `OCEANDELAY_API_KEY` values to Git. Use `.env.example` as a template only.
- **Reverse Proxy & TLS**: Run FastAPI (`uvicorn`) behind a reverse proxy (e.g., Nginx or Caddy) with HTTPS enabled rather than exposing raw HTTP ports directly to the public internet.
