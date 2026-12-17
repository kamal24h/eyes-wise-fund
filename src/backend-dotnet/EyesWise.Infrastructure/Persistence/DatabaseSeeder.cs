using EyesWise.Application.Interfaces;
using EyesWise.Domain.Entities;
using EyesWise.Domain.Entities.Core;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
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
            var configuration = services.GetRequiredService<IConfiguration>();

            // 1. اعمال خودکار Migrationهای در انتظار روی SQL Server
            if ((await context.Database.GetPendingMigrationsAsync()).Any())
            {
                logger.LogInformation("در حال اعمال Migrationهای جدید روی SQL Server...");
                await context.Database.MigrateAsync();
                logger.LogInformation("Migrationهای دیتابیس با موفقیت اعمال شدند.");
            }

            // 2. تزریق نمادها و کندل‌های تاریخی (در صورت خالی بودن)
            if (!await context.Symbols.AnyAsync())
            {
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

                var candles = GenerateHistoricalCandles(initialSymbols, daysCount: 180);
                await bulkRepo.BulkInsertCandlesAsync(candles);

                logger.LogInformation("تزریق {SymbolCount} نماد و {CandleCount} کندل تاریخی با موفقیت انجام شد.",
                    initialSymbols.Count, candles.Count);
            }

            // 3. تزریق یا به‌روزرسانی کاربر ادمین و پرتفوی/دیده‌بان نمونه
            await SeedAdminUserAsync(context, configuration, logger);
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "خطا در مقداردهی اولیه دیتابیس (Migration / Seeding)");
            throw;
        }
    }

    private static async Task SeedAdminUserAsync(EyesWiseDbContext context, IConfiguration configuration, ILogger logger)
    {
        var adminEmail = configuration["AdminSeed:Email"] ?? "admin@eyeswisefund.ir";
        var adminPassword = configuration["AdminSeed:Password"] ?? "Admin@123456";

        var existingAdmin = await context.Users.FirstOrDefaultAsync(u => u.Email == adminEmail);
        if (existingAdmin is not null)
        {
            existingAdmin.PasswordHash = BCrypt.Net.BCrypt.HashPassword(adminPassword);
            existingAdmin.Role = "Admin";
            existingAdmin.IsActive = true;
            await context.SaveChangesAsync();
            logger.LogInformation("رمز عبور و نقش حساب کاربری ادمین ({Email}) به‌روزرسانی شد.", adminEmail);
            return;
        }

        logger.LogInformation("در حال ایجاد حساب کاربری ادمین ({Email})...", adminEmail);

        var adminUser = new User
        {
            FullName = "مدیر سیستم آیزوایزفاند",
            Email = adminEmail,
            Role = "Admin",
            IsActive = true,
            Tier = SubscriptionTier.Institutional,
            CreatedAtUtc = DateTime.UtcNow,
            PasswordHash = BCrypt.Net.BCrypt.HashPassword(adminPassword)
        };

        context.Users.Add(adminUser);
        await context.SaveChangesAsync();

        var symbols = await context.Symbols.AsNoTracking().ToListAsync();
        var foolad = symbols.FirstOrDefault(s => s.Isin == "IRO1FOLD0001");
        var khodro = symbols.FirstOrDefault(s => s.Isin == "IRO1IKCO0001");
        var shepna = symbols.FirstOrDefault(s => s.Isin == "IRO1PNES0001");

        if (foolad is not null && khodro is not null && shepna is not null)
        {
            context.UserWatchlists.AddRange(
                new UserWatchlist { UserId = adminUser.Id, SymbolId = foolad.Id },
                new UserWatchlist { UserId = adminUser.Id, SymbolId = khodro.Id },
                new UserWatchlist { UserId = adminUser.Id, SymbolId = shepna.Id }
            );

            context.PortfolioPositions.AddRange(
                new PortfolioPosition
                {
                    UserId = adminUser.Id,
                    SymbolId = foolad.Id,
                    Quantity = 50_000,
                    AverageBuyPrice = 4120
                },
                new PortfolioPosition
                {
                    UserId = adminUser.Id,
                    SymbolId = shepna.Id,
                    Quantity = 30_000,
                    AverageBuyPrice = 5950
                }
            );

            await context.SaveChangesAsync();
        }

        logger.LogInformation("حساب کاربری ادمین با موفقیت ایجاد شد.");
    }

    private static List<DailyCandle> GenerateHistoricalCandles(List<Symbol> symbols, int daysCount)
    {
        var allCandles = new List<DailyCandle>(symbols.Count * daysCount);
        var random = new Random(42);
        var startDate = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(-daysCount));

        double[] basePrices = [4200, 2850, 6100, 3400, 7500];

        for (int s = 0; s < symbols.Count; s++)
        {
            var symbol = symbols[s];
            double currentClose = basePrices[s % basePrices.Length];

            for (int d = 0; d < daysCount; d++)
            {
                var date = startDate.AddDays(d);

                if (date.DayOfWeek is DayOfWeek.Thursday or DayOfWeek.Friday)
                    continue;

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