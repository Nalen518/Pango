# The agent service for a host such as Railway (the web app deploys separately, from web/, on Vercel).
# Built from the repo root because the agent reads contracts/deployments/84532.json. Secrets come from the host's
# variables, never from this image: .dockerignore keeps .env and local databases out of the build.
FROM ghcr.io/astral-sh/uv:python3.11-bookworm-slim
WORKDIR /app
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy UV_PYTHON_DOWNLOADS=never
COPY agent/pyproject.toml agent/uv.lock agent/README.md agent/
RUN uv sync --project agent --frozen --no-dev --no-install-project
COPY agent/src agent/src
COPY contracts/deployments/84532.json contracts/deployments/84532.json
RUN uv sync --project agent --frozen --no-dev
# Base Sepolia only; the database lives on the volume mounted at /data; the host sets PORT.
ENV HOST=0.0.0.0 CHAIN_ID=84532 DATABASE_URL=sqlite:////data/pango.db
CMD ["uv", "run", "--project", "agent", "--no-sync", "agent"]
