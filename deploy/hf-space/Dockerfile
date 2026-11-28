# Hugging Face Space (Docker SDK) for the CreditGate API.
# The Space repo only needs THIS file plus README.md (next to it): the image clones the public
# GitHub repo at build time, so GitHub stays the single source of truth for the code, data and models.
# To ship new code: push to GitHub, then Space -> Settings -> "Factory rebuild" (a normal restart
# reuses the cached clone layer and would NOT pick up new commits).
FROM python:3.13-slim

# libgomp1: OpenMP runtime that xgboost needs. git: for the clone below.
RUN apt-get update \
    && apt-get install -y --no-install-recommends git libgomp1 \
    && rm -rf /var/lib/apt/lists/*

# Spaces run as uid 1000. Create the app dir as root and hand it over BEFORE switching user:
# WORKDIR after USER would create it root-owned, and the clone below would fail to write to it.
RUN useradd -m -u 1000 user \
    && mkdir -p /home/user/app \
    && chown user:user /home/user/app
USER user
ENV HOME=/home/user \
    PATH=/home/user/.local/bin:$PATH \
    PYTHONUNBUFFERED=1
WORKDIR /home/user/app

ARG REPO_URL=https://github.com/Xx-D3V-xX/Codessaince.git
ARG REPO_REF=main
RUN git clone --depth 1 --branch "${REPO_REF}" "${REPO_URL}" .

RUN pip install --no-cache-dir -r requirements-api.txt

# engine.py may spill feature batches to data/features/ -- must exist and be writable
RUN mkdir -p data/features

EXPOSE 7860
CMD ["bash", "deploy/start.sh"]
