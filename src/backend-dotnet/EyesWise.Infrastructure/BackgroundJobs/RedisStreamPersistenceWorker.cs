using System.Collections.Concurrent;
using EyesWise.Application.Interfaces;
using EyesWise.Domain.Entities;
using EyesWise.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using StackExchange.Redis;

namespace EyesWise.Infrastructure.BackgroundJobs;

public class RedisStreamPersistenceWorker : BackgroundService
{
    private readonly IConnectionMultiplexer _redis;
    private readonly IServiceScopeFactory _scopeFactory;
    private readonly ILogger<RedisStreamPersistenceWorker> _logger;

    private const string StreamKey = "stream:market:raw";
    private const string GroupName = "eyeswise_persistence_group";
    private const string ConsumerName = "dotnet_bulk_worker_1";

    // تنظیمات تجمیع (Batching): ذخیره هر 5 ثانیه یا هر 200 رکورد
    private const int MaxBatchSize = 200;
    private static readonly TimeSpan FlushInterval = TimeSpan.FromSeconds(5);

    private readonly ConcurrentDictionary<string, int> _symbolIdCache = new();

    public RedisStreamPersistenceWorker(
        IConnectionMultiplexer redis,
        IServiceScopeFactory scopeFactory,
        ILogger<RedisStreamPersistenceWorker> logger)
    {
        _redis = redis;
        _scopeFactory = scopeFactory;
        _logger = logger;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var db = _redis.GetDatabase();

        // 1. ایجاد Consumer Group مخصوص دات‌نت (در صورت عدم وجود)
        try
        {
            await db.StreamCreateConsumerGroupAsync(StreamKey, GroupName, StreamPosition.NewMessages, createStream: true);
        }
        catch (RedisServerException ex) when (ex.Message.Contains("BUSYGROUP"))
        {
            // گروه از قبل ساخته شده است
        }

        // 2. بارگذاری اولیه نقشه ISIN به SymbolId در حافظه برای حذف کوئری‌های تکراری
        await RefreshSymbolMapAsync(stoppingToken);

        var tickBuffer = new List<IntradayTick>(MaxBatchSize);
        var messageIdsBuffer = new List<RedisValue>(MaxBatchSize);
        var lastFlushTime = DateTime.UtcNow;

        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                // خواندن حداکثر 100 پیام جدید از Stream
                var entries = await db.StreamReadGroupAsync(
                    StreamKey,
                    GroupName,
                    ConsumerName,
                    ">",
                    count: 100);

                if (entries.Length > 0)
                {
                    foreach (var entry in entries)
                    {
                        if (TryParseTick(entry, out var tick))
                        {
                            tickBuffer.Add(tick!);
                        }
                        messageIdsBuffer.Add(entry.Id);
                    }
                }
                else
                {
                    // جلوگیری از چرخش بیکار CPU زمانی که بازار بسته است
                    await Task.Delay(250, stoppingToken);
                }

                // بررسی شرط تخلیه بافر (پر شدن ظرفیت یا گذشت 5 ثانیه)
                bool shouldFlush = tickBuffer.Count >= MaxBatchSize ||
                                   (messageIdsBuffer.Count > 0 && DateTime.UtcNow - lastFlushTime >= FlushInterval);

                if (shouldFlush)
                {
                    await FlushToDatabaseAsync(db, tickBuffer, messageIdsBuffer, stoppingToken);
                    lastFlushTime = DateTime.UtcNow;
                }
            }
            catch (OperationCanceledException)
            {
                break;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "خطا در خواندن یا ذخیره‌سازی دسته‌ای تیک‌ها از Redis Stream");
                await Task.Delay(2000, stoppingToken);
            }
        }

        // تخلیه نهایی بافر هنگام خاموش شدن برنامه
        if (messageIdsBuffer.Count > 0)
        {
            await FlushToDatabaseAsync(db, tickBuffer, messageIdsBuffer, CancellationToken.None);
        }
    }

    private async Task FlushToDatabaseAsync(
        IDatabase redisDb,
        List<IntradayTick> ticks,
        List<RedisValue> messageIds,
        CancellationToken ct)
    {
        if (ticks.Count > 0)
        {
            using var scope = _scopeFactory.CreateScope();
            var bulkRepo = scope.ServiceProvider.GetRequiredService<ITickBulkRepository>();

            // درج یکجا در SQL Server با SqlBulkCopy
            await bulkRepo.BulkInsertTicksAsync(ticks, ct);
            _logger.LogInformation("تعداد {Count} تیک معاملاتی با موفقیت در SQL Server آرشیو شد.", ticks.Count);
        }

        // تایید پردازش پیام‌ها در Redis پس از اطمینان از ذخیره در دیتابیس (At-Least-Once Delivery)
        if (messageIds.Count > 0)
        {
            await redisDb.StreamAcknowledgeAsync(StreamKey, GroupName, messageIds.ToArray());
        }

        ticks.Clear();
        messageIds.Clear();
    }

    private bool TryParseTick(StreamEntry entry, out IntradayTick? tick)
    {
        tick = null;
        var dict = entry.Values.ToDictionary(x => x.Name.ToString(), x => x.Value);

        if (!dict.TryGetValue("isin", out var isinVal)) return false;
        var isin = isinVal.ToString();

        if (!_symbolIdCache.TryGetValue(isin, out var symbolId)) return false;

        var tsMs = (long)dict["ts"];
        tick = new IntradayTick
        {
            SymbolId = symbolId,
            Price = (double)dict["price"],
            Volume = (long)dict["volume"],
            BuyVolume = (long)dict["buy_vol"],
            SellVolume = (long)dict["sell_vol"],
            TradeTimeUtc = DateTimeOffset.FromUnixTimeMilliseconds(tsMs).UtcDateTime
        };

        return true;
    }

    private async Task RefreshSymbolMapAsync(CancellationToken ct)
    {
        using var scope = _scopeFactory.CreateScope();
        var dbContext = scope.ServiceProvider.GetRequiredService<EyesWiseDbContext>();

        var symbols = await dbContext.Symbols
            .AsNoTracking()
            .Select(s => new { s.Isin, s.Id })
            .ToListAsync(ct);

        foreach (var s in symbols)
        {
            _symbolIdCache[s.Isin] = s.Id;
        }
    }
}