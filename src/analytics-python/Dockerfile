FROM python:3.11-slim

WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY ./app ./app

# اجرای هم‌زمان Worker استریم و سرویس FastAPI (یا اجرای ماژول اصلی)
CMD ["python", "-m", "app.main"]