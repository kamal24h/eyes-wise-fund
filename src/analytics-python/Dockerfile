# Dockerfile for analytics-python
# syntax=docker/dockerfile:1.7
FROM python:3.11-slim-bookworm

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PYTHONPATH=/app \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    PIP_INDEX_URL=https://pypi.tuna.tsinghua.edu.cn/simple \
    PIP_TRUSTED_HOST=pypi.tuna.tsinghua.edu.cn

# ============================================================
# تنظیم میرور Debian لیارا (ایمیج پایه Debian bookworm است، نه Ubuntu)
# ============================================================
RUN mkdir -p /etc/apt/backup \
    && for f in /etc/apt/sources.list /etc/apt/sources.list.d/debian.sources; do \
         b="/etc/apt/backup/$(basename "$f")"; \
         [ -f "$f" ] && [ ! -e "$b" ] && cp "$f" "$b"; \
       done \
    && truncate -s 0 /etc/apt/sources.list \
    && CODENAME=$(. /etc/os-release && echo "$VERSION_CODENAME") \
    && printf "Types: deb\nURIs: https://linux-mirror.liara.ir/repository/debian\nSuites: %s %s-updates\nComponents: main non-free-firmware\nSigned-By: /usr/share/keyrings/debian-archive-keyring.gpg\n\nTypes: deb\nURIs: https://linux-mirror.liara.ir/repository/debian-security\nSuites: %s-security\nComponents: main non-free-firmware\nSigned-By: /usr/share/keyrings/debian-archive-keyring.gpg\n" \
       "$CODENAME" "$CODENAME" "$CODENAME" \
       > /etc/apt/sources.list.d/debian.sources

# نصب پیش‌نیازهای سیستمی و درایور ODBC 18 مایکروسافت برای اتصال pyodbc به SQL Server
RUN apt-get update && apt-get install -y --no-install-recommends \
    curl \
    gnupg2 \
    apt-transport-https \
    unixodbc-dev \
    unixodbc \
    g++ \
    && curl -fsSL https://packages.microsoft.com/keys/microsoft.asc | gpg --dearmor -o /usr/share/keyrings/microsoft-prod.gpg \
    && echo "deb [arch=amd64 signed-by=/usr/share/keyrings/microsoft-prod.gpg] https://packages.microsoft.com/debian/12/prod bookworm main" > /etc/apt/sources.list.d/mssql-release.list \
    && apt-get update \
    && ACCEPT_EULA=Y apt-get install -y --no-install-recommends msodbcsql18 \
    && apt-get clean && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# نصب پکیج‌ها از میرور پایتون (حداکثر استفاده از کش لایه‌های داکر)
COPY requirements.txt .
RUN --mount=type=cache,target=/root/.cache/pip \
    pip install \
        --index-url https://pypi.tuna.tsinghua.edu.cn/simple \
        --trusted-host pypi.tuna.tsinghua.edu.cn \
        -r requirements.txt

# کپی استاندارد محتویات پروژه به /app (فولدر app دقیقاً در /app/app قرار می‌گیرد نه /app/app/app)
COPY . .

# ایجاد و تنظیم کاربر غیرروت (Non-root)
RUN useradd --create-home --uid 1000 appuser \
    && chown -R appuser:appuser /app
USER appuser

EXPOSE 8000

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--proxy-headers"]