---
title: CreditGate API
emoji: 🏦
colorFrom: blue
colorTo: indigo
sdk: docker
app_port: 7860
pinned: false
short_description: Explainable NBFC credit underwriting API (FastAPI, XGBoost, SHAP)
---

Backend for **CreditGate**, an explainable credit underwriting platform with a configurable
business-rules engine. Source, architecture and the frontend live on GitHub:
https://github.com/Xx-D3V-xX/Codessaince

- `/health` - liveness check (the app takes ~1 minute to boot while it builds its dataset)
- `/api-reference` - interactive OpenAPI docs
- `/docs` - system documentation page
