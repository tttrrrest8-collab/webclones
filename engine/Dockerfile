FROM python:3.12-slim

ENV PYTHONUNBUFFERED=1 \
    PLAYWRIGHT_BROWSERS_PATH=/ms-playwright \
    HOST=0.0.0.0 \
    PORT=8000 \
    SESSION_ROOT=/tmp/engine-sessions \
    HEADLESS=1

WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt \
    && python -m playwright install --with-deps chromium \
    && ln -sf /usr/bin/chromium /usr/bin/google-chrome 2>/dev/null || true

COPY api.py .
EXPOSE 8000
CMD ["python", "api.py"]
