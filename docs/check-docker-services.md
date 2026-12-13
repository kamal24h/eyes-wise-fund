
# ۱. تعداد نمادها در SQL
docker compose exec sqlserver /opt/mssql-tools18/bin/sqlcmd -S localhost -U sa -P "$MSSQL_SA_PASSWORD" -C -Q "SELECT COUNT(*) FROM [Market].[Symbols]"

# ۲. تعداد پیام‌ها در Redis stream
docker compose exec redis redis-cli -a "$REDIS_PASSWORD" XLEN stream:market:ticks

# ۳. لاگ analytics
docker compose logs --tail=50 analytics