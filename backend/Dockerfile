# Nora MedLink API (FastAPI). Built by .github/workflows/deploy.yml from this folder as the build context.
# BioBERT (torch) is not installed: the production setup runs with BIOBERT_ENABLED=0 and the fixed rules.
FROM python:3.11-slim

LABEL org.opencontainers.image.source="https://github.com/ErhaRafiq/noramedlink"

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    BIOBERT_ENABLED=0

# libgomp1: onnxruntime (OCR). curl is not needed; the health check uses Python.
RUN apt-get update \
    && apt-get install -y --no-install-recommends libgomp1 \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --create-home --uid 10001 nora

WORKDIR /app/backend
COPY requirements.txt .
RUN pip install --default-timeout=120 --retries 5 -r requirements.txt

COPY . .
# Uploads and the OCR model cache live on named volumes; creating them here gives the volumes this owner.
RUN mkdir -p uploads models && chown -R nora:nora /app
USER nora

EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
    CMD python -c "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=4).status == 200 else 1)"

# One worker: rate limit counters and the background workers (email, push, home visits) live in process memory.
# main.py runs `alembic upgrade head` at startup. --proxy-headers is not needed: the app reads X-Forwarded-For itself.
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
