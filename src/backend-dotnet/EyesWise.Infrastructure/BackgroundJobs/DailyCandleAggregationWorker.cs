using EyesWise.Infrastructure.Persistence;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace EyesWise.Infrastructure.BackgroundJobs;

public class DailyCandleAggregationWorker : BackgroundService
{
    private readonly IServiceScopeFactory _scopeFactory;
    private readonly ILogger<DailyCandleAggregationWorker> _logger;

    // منطقه زمانی تهران برای تنظیم دقیق ساعت پایان بازار (13:00)
    private static readonly TimeZoneInfo TehranTimeZone = ResolveTehranTimeZone();

    // ساعت اجرای تجمیع (تهران): 13:05
    private static readonly TimeOnly RunAtTehran = new(13, 5);

    public DailyCandleAggregationWorker(
        IServiceScopeFactory scopeFactory,
        ILogger<DailyCandleAggregationWorker> logger)
    {
        _scopeFactory = scopeFactory;
        _logger = logger;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        // ---- Catch-up: اگر بعد از ساعت اجرا استارت شدیم، روز معاملاتی اخیر را همین حالا تجمیع کن ----
        try
        {
            await CatchUpAsync(stoppingToken);
        }
        catch (OperationCanceledException) { return; }
        catch (Exception ex)
        {
            _logger.LogError(ex, "خطا در catch-up اولیه تجمیع کندل روزانه");
        }

        while (!stoppingToken.IsCancellationRequested)
        {
            var delay = CalculateDelayUntilNextRun();
            _logger.LogInformation("سرویس تجمیع کندل روزانه تا {Delay} دیگر اجرا خواهد شد.", delay);

            try
            {
                await Task.Delay(delay, stoppingToken);
            }
            catch (OperationCanceledException)
            {
                break;
            }

            var tehranNow = TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow, TehranTimeZone);

            // بورس تهران پنج‌شنبه و جمعه تعطیل است
            if (tehranNow.DayOfWeek is DayOfWeek.Thursday or DayOfWeek.Friday)
                continue;

            await AggregateDailyCandlesAsync(DateOnly.FromDateTime(tehranNow), stoppingToken);
        }
    }

    /// <summary>
    /// اگر worker بعد از ساعت 13:05 استارت شود و روز معاملاتی باشد،
    /// همان روز را تجمیع می‌کند تا داده‌ی روز جاری از دست نرود.
    /// </summary>
    private async Task CatchUpAsync(CancellationToken ct)
    {
        var tehranNow = TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow, TehranTimeZone);

        if (tehranNow.DayOfWeek is DayOfWeek.Thursday or DayOfWeek.Friday)
            return;

        var todayRun = tehranNow.Date.Add(RunAtTehran.ToTimeSpan());
        if (tehranNow >= todayRun)
        {
            _logger.LogInformation("Catch-up: تجمیع روز جاری ({Date}) آغاز می‌شود.", DateOnly.FromDateTime(tehranNow));
            await AggregateDailyCandlesAsync(DateOnly.FromDateTime(tehranNow), ct);
        }
    }

    public async Task AggregateDailyCandlesAsync(DateOnly targetDateTehran, CancellationToken ct)
    {
        // بازه‌ی روز بر اساس منطقه‌ی زمانی تهران محاسبه می‌شود (نه UTC)
        var tehranStart = targetDateTehran.ToDateTime(TimeOnly.MinValue);
        var startUtc = TimeZoneInfo.ConvertTimeToUtc(
            DateTime.SpecifyKind(tehranStart, DateTimeKind.Unspecified), TehranTimeZone);
        var endUtc = startUtc.AddDays(1);

        const string sql = @"
            WITH DailyStats AS (
                SELECT DISTINCT
                    SymbolId,
                    CAST(TradeTimeUtc AS DATE) AS TradeDate,
                    FIRST_VALUE(Price) OVER (PARTITION BY SymbolId ORDER BY TradeTimeUtc ASC, Id ASC) AS [Open],
                    MAX(Price) OVER (PARTITION BY SymbolId) AS [High],
                    MIN(Price) OVER (PARTITION BY SymbolId) AS [Low],
                    LAST_VALUE(Price) OVER (
                        PARTITION BY SymbolId ORDER BY TradeTimeUtc ASC, Id ASC
                        ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING
                    ) AS [Close],
                    SUM(CAST(Price AS DECIMAL(20, 4)) * Volume) OVER (PARTITION BY SymbolId) /
                        NULLIF(SUM(Volume) OVER (PARTITION BY SymbolId), 0) AS FinalPrice,
                    SUM(Volume) OVER (PARTITION BY SymbolId) AS Volume,
                    SUM(CAST(Price AS DECIMAL(20, 4)) * Volume) OVER (PARTITION BY SymbolId) AS [Value],
                    COUNT(Id) OVER (PARTITION BY SymbolId) AS TradeCount
                FROM [History].[IntradayTicks]
                WHERE TradeTimeUtc >= @StartUtc AND TradeTimeUtc < @EndUtc
            )
            MERGE INTO [History].[DailyCandles] AS Target
            USING DailyStats AS Source
            ON (Target.SymbolId = Source.SymbolId AND Target.TradeDate = Source.TradeDate)
            WHEN MATCHED THEN UPDATE SET
                Target.[Open] = Source.[Open], Target.[High] = Source.[High],
                Target.[Low] = Source.[Low], Target.[Close] = Source.[Close],
                Target.FinalPrice = ISNULL(CAST(Source.FinalPrice AS FLOAT), Source.[Close]),
                Target.Volume = Source.Volume, Target.[Value] = CAST(Source.[Value] AS DECIMAL(20, 0)),
                Target.TradeCount = Source.TradeCount
            WHEN NOT MATCHED THEN INSERT (SymbolId, TradeDate, [Open], [High], [Low], [Close], FinalPrice, Volume, [Value], TradeCount)
            VALUES (Source.SymbolId, Source.TradeDate, Source.[Open], Source.[High], Source.[Low], Source.[Close],
                    ISNULL(CAST(Source.FinalPrice AS FLOAT), Source.[Close]), Source.Volume,
                    CAST(Source.[Value] AS DECIMAL(20, 0)), Source.TradeCount);";

        try
        {
            using var scope = _scopeFactory.CreateScope();
            var dbContext = scope.ServiceProvider.GetRequiredService<EyesWiseDbContext>();

            var affectedRows = await dbContext.Database.ExecuteSqlRawAsync(
                sql,
                [new SqlParameter("@StartUtc", startUtc), new SqlParameter("@EndUtc", endUtc)],
                ct);

            _logger.LogInformation(
                "تجمیع کندل‌های روز {Date} انجام شد. ردیف‌های به‌روزشده: {Rows}",
                targetDateTehran, affectedRows);
        }
        catch (OperationCanceledException) when (ct.IsCancellationRequested)
        {
            // خروج تمیز هنگام shutdown
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "خطا در تجمیع کندل‌های روزانه برای تاریخ {Date}", targetDateTehran);
        }
    }

    private static TimeSpan CalculateDelayUntilNextRun()
    {
        var tehranNow = TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow, TehranTimeZone);
        var nextRunTehran = tehranNow.Date.Add(RunAtTehran.ToTimeSpan());
        if (tehranNow >= nextRunTehran)
            nextRunTehran = nextRunTehran.AddDays(1);
        return nextRunTehran - tehranNow;
    }

    /// <summary>
    /// در برخی ایمیج‌های لینوکسی (مثلاً alpine) ممکن است tzdata نصب نباشد.
    /// این متد یک fallback با offset ثابت +03:30 می‌سازد.
    /// </summary>
    private static TimeZoneInfo ResolveTehranTimeZone()
    {
        try
        {
            return TimeZoneInfo.FindSystemTimeZoneById("Asia/Tehran");
        }
        catch (TimeZoneNotFoundException)
        {
            return TimeZoneInfo.CreateCustomTimeZone(
                "Asia/Tehran-Fallback", TimeSpan.FromMinutes(210), "Tehran", "Tehran");
        }
        catch (InvalidTimeZoneException)
        {
            return TimeZoneInfo.CreateCustomTimeZone(
                "Asia/Tehran-Fallback", TimeSpan.FromMinutes(210), "Tehran", "Tehran");
        }
    }
}