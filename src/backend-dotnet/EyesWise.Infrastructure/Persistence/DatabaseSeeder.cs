using EyesWise.Application.Interfaces;
using EyesWise.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace EyesWise.Infrastructure.Persistence;

public static class DatabaseSeeder
{
    public static async Task InitializeDatabaseAsync(this IServiceProvider serviceProvider)
    {
        using var scope = serviceProvider.CreateScope();
        var services = scope.ServiceProvider;
        var logger = services.GetRequiredService<ILogger<EyesWiseDbContext>>();

        try
        {
            var context = services.GetRequiredService<EyesWiseDbContext>();
            var bulkRepo = services.GetRequiredService<ITickBulkRepository>();

            // 1. اعمال خودکار Migrationهای در انتظار
            if ((await context.Database.GetPendingMigrationsAsync()).Any())
            {
                logger.LogInformation("در حال اعمال Migrationهای جدید روی SQL Server...");
                await context.Database.MigrateAsync();
            }

            // 2. بررسی وجود داده اولیه؛ اگر جدول نمادها پر است، خارج شو
            if (await context.Symbols.AnyAsync())
            {
                return;
            }

            logger.LogInformation("در حال تزریق نمادهای اولیه و تاریخچه کندل‌ها (Data Seeding)...");

            var initialSymbols = new List<Symbol>
            {
                new() { Isin = "IRO1FOLD0001", Ticker = "فولاد", CompanyName = "فولاد مبارکه اصفهان", SectorId = 27, TotalShares = 800_000_000_000 },
                new() { Isin = "IRO1IKCO0001", Ticker = "خودرو", CompanyName = "ایران خودرو", SectorId = 34, TotalShares = 301_635_792_000 },
                new() { Isin = "IRO1PNES0001", Ticker = "شپنا", CompanyName = "پالایش نفت اصفهان", SectorId = 23, TotalShares = 315_000_000_000 },
                new() { Isin = "IRO1BMLT0001", Ticker = "وبملت", CompanyName = "بانک ملت", SectorId = 57, TotalShares = 353_000_000_000 },
                new() { Isin = "IRO1MSMI0001", Ticker = "فملی", CompanyName = "ملی صنایع مس ایران", SectorId = 27, TotalShares = 600_000_000_000 }
            };

            await context.Symbols.AddRangeAsync(initialSymbols);
            await context.SaveChangesAsync();

            // 3. تولید 180 روز کندل تاریخی واقع‌گرایانه برای هر نماد
            var candles = GenerateHistoricalCandles(initialSymbols, daysCount: 180);

            // استفاده از SqlBulkCopy برای درج فوق‌سریع رکوردهای تاریخی
            await bulkRepo.BulkInsertCandlesAsync(candles);

            logger.LogInformation("تزریق {SymbolCount} نماد و {CandleCount} کندل تاریخی با موفقیت انجام شد.",
                initialSymbols.Count, candles.Count);
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "خطا در مقداردهی اولیه دیتابیس (Migration / Seeding)");
            throw;
        }
    }

    private static List<DailyCandle> GenerateHistoricalCandles(List<Symbol> symbols, int daysCount)
    {
        var allCandles = new List<DailyCandle>(symbols.Count * daysCount);
        var random = new Random(42); // Seed ثابت برای تولید داده‌های قابل تکرار
        var startDate = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(-daysCount));

        // قیمت پایه متفاوت برای هر نماد
        double[] basePrices = [4200, 2850, 6100, 3400, 7500];

        for (int s = 0; s < symbols.Count; s++)
        {
            var symbol = symbols[s];
            double currentClose = basePrices[s % basePrices.Length];

            for (int d = 0; d < daysCount; d++)
            {
                var date = startDate.AddDays(d);

                // رد کردن پنج‌شنبه و جمعه (روزهای تعطیل بورس تهران)
                if (date.DayOfWeek is DayOfWeek.Thursday or DayOfWeek.Friday)
                    continue;

                // شبیه‌سازی نوسان روزانه بین -5% تا +5% (دامنه نوسان بورس)
                double changePercent = (random.NextDouble() * 0.10) - 0.05;
                double open = Math.Round(currentClose * (1 + ((random.NextDouble() * 0.02) - 0.01)));
                double close = Math.Round(open * (1 + changePercent));

                double high = Math.Round(Math.Max(open, close) * (1 + (random.NextDouble() * 0.025)));
                double low = Math.Round(Math.Min(open, close) * (1 - (random.NextDouble() * 0.025)));
                double finalPrice = Math.Round((open + high + low + close) / 4.0);

                long volume = random.Next(15_000_000, 250_000_000);
                decimal value = (decimal)(volume * finalPrice);
                int tradeCount = random.Next(2_500, 35_000);

                allCandles.Add(new DailyCandle
                {
                    SymbolId = symbol.Id,
                    TradeDate = date,
                    Open = open,
                    High = high,
                    Low = low,
                    Close = close,
                    FinalPrice = finalPrice,
                    Volume = volume,
                    Value = value,
                    TradeCount = tradeCount
                });

                currentClose = close;
            }
        }

        return allCandles;
    }
}