using System.Collections.Concurrent;
using EyesWise.Application.Interfaces;
using EyesWise.Domain.Entities;
using EyesWise.Infrastructure.Persistence;
using MessagePack;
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

    // هر دو stream پشتیبانی می‌شوند
    private const string StreamRawKey = "stream:market:raw";
    private const string StreamTicksKey = "stream:market:ticks";
    private const string GroupName = "eyeswise_persistence_group";
    private const string ConsumerName = "dotnet_bulk_worker_1";

    // تنظیمات تجمیع (Batching): ذخیره هر 5 ثانیه یا هر 200 رکورد
    private const int MaxBatchSize = 200;
    private static readonly TimeSpan FlushInterval = TimeSpan.FromSeconds(5);

    // رفرش نقشه نمادها (برای نمادهای جدید)
    private static readonly TimeSpan SymbolMapRefreshInterval = TimeSpan.FromMinutes(5);

    // بازه‌ی reclaim پیام‌های معلق (PEL) برای جلوگیری از leak
    private static readonly TimeSpan PendingReclaimIdle = TimeSpan.FromMinutes(2);

    private readonly ConcurrentDictionary<string, int> _symbolIdCache = new();
    private DateTime _lastSymbolMapRefreshUtc = DateTime.MinValue;

    // شناسه‌ی پیام‌هایی که به‌خاطر isin ناشناخته parse نشدند؛ ack نمی‌شوند تا بعد از refresh دوباره تلاش شوند
    private readonly ConcurrentDictionary<string, bool> _deferredAckIds = new();

    private static readonly MessagePackSerializerOptions MsgPackOptions =
        MessagePackSerializerOptions.Standard.WithSecurity(MessagePackSecurity.UntrustedData);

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
        foreach (var stream in new[] { StreamRawKey, StreamTicksKey })
        {
            try
            {
                await db.StreamCreateConsumerGroupAsync(stream, GroupName, StreamPosition.NewMessages, createStream: true);
            }
            catch (RedisServerException ex) when (ex.Message.Contains("BUSYGROUP"))
            {
                // گروه از قبل ساخته شده است
            }
        }

        // 2. بارگذاری اولیه نقشه ISIN به SymbolId در حافظه
        await RefreshSymbolMapAsync(stoppingToken);
        _lastSymbolMapRefreshUtc = DateTime.UtcNow;

        var tickBuffer = new List<IntradayTick>(MaxBatchSize);
        var messageIdsBuffer = new List<(string Stream, RedisValue Id)>(MaxBatchSize);
        var lastFlushTime = DateTime.UtcNow;

        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                // رفرش دوره‌ای نقشه نمادها
                if (DateTime.UtcNow - _lastSymbolMapRefreshUtc >= SymbolMapRefreshInterval)
                {
                    await RefreshSymbolMapAsync(stoppingToken);
                    _lastSymbolMapRefreshUtc = DateTime.UtcNow;
                }

                // reclaim پیام‌های معلق (PEL) برای جلوگیری از leak
                await ReclaimPendingAsync(db, StreamRawKey, stoppingToken);
                await ReclaimPendingAsync(db, StreamTicksKey, stoppingToken);

                var rawEntries = await db.StreamReadGroupAsync(StreamRawKey, GroupName, ConsumerName, ">", count: 100);
                var tickEntries = await db.StreamReadGroupAsync(StreamTicksKey, GroupName, ConsumerName, ">", count: 100);

                var totalRead = 0;

                foreach (var entry in rawEntries)
                {
                    if (TryParseLegacyFlatTick(entry, out var tick))
                    {
                        tickBuffer.Add(tick!);
                    }
                    else
                    {
                        // اگر isin ناشناخته بود، ack را به تعویق بینداز تا بعد از refresh دوباره تلاش شود
                        var isin = GetIsinSafe(entry);
                        if (isin is not null && !_symbolIdCache.ContainsKey(isin))
                        {
                            _deferredAckIds[entry.Id.ToString()] = true;
                            totalRead++;
                            continue;
                        }
                    }
                    messageIdsBuffer.Add((StreamRawKey, entry.Id));
                    totalRead++;
                }

                foreach (var entry in tickEntries)
                {
                    if (TryParseMsgPackTick(entry, out var tick))
                    {
                        tickBuffer.Add(tick!);
                    }
                    else
                    {
                        var isin = GetIsinSafe(entry);
                        if (isin is not null && !_symbolIdCache.ContainsKey(isin))
                        {
                            _deferredAckIds[entry.Id.ToString()] = true;
                            totalRead++;
                            continue;
                        }
                    }
                    messageIdsBuffer.Add((StreamTicksKey, entry.Id));
                    totalRead++;
                }

                // جلوگیری از چرخش بیکار CPU زمانی که بازار بسته است
                if (totalRead == 0)
                {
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
            catch (OperationCanceledException) { break; }
            catch (Exception ex)
            {
                _logger.LogError(ex, "خطا در خواندن یا ذخیره‌سازی دسته‌ای تیک‌ها از Redis Stream");
                await Task.Delay(2000, stoppingToken);
            }
        }

        if (messageIdsBuffer.Count > 0)
            await FlushToDatabaseAsync(db, tickBuffer, messageIdsBuffer, CancellationToken.None);
    }

    /// <summary>
    /// reclaim پیام‌های معلق قدیمی که ack نشده‌اند (مثلاً به‌خاطر crash قبلی)
    /// تا از انباشت PEL و از دست رفتن داده جلوگیری شود.
    /// </summary>
    private async Task ReclaimPendingAsync(IDatabase db, string stream, CancellationToken ct)
    {
        try
        {
            var pending = await db.StreamPendingAsync(stream, GroupName);
            if (pending.PendingMessageCount == 0) return;

            var reclaimed = await db.StreamAutoClaimAsync(
                stream, GroupName, ConsumerName, (long)PendingReclaimIdle.TotalMilliseconds,
                "0-0", count: 50);

            if (reclaimed.ClaimedEntries.Length > 0)
            {
                _logger.LogWarning(
                    "Reclaim: {Count} پیام معلق از stream {Stream} بازیابی شد.",
                    reclaimed.ClaimedEntries.Length, stream);
            }
        }
        catch (RedisServerException ex) when (ex.Message.Contains("NOGROUP"))
        {
            // گروه هنوز ساخته نشده
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "خطا در reclaim پیام‌های معلق stream {Stream}", stream);
        }
    }

    private async Task FlushToDatabaseAsync(
        IDatabase redisDb,
        List<IntradayTick> ticks,
        List<(string Stream, RedisValue Id)> messageIds,
        CancellationToken ct)
    {
        if (ticks.Count > 0)
        {
            using var scope = _scopeFactory.CreateScope();
            var bulkRepo = scope.ServiceProvider.GetRequiredService<ITickBulkRepository>();
            await bulkRepo.BulkInsertTicksAsync(ticks, ct);
            // _logger.LogInformation("تعداد {Count} تیک معاملاتی در SQL Server آرشیو شد.", ticks.Count);
        }

        // Ack به تفکیک stream
        foreach (var group in messageIds.GroupBy(m => m.Stream))
        {
            try
            {
                await redisDb.StreamAcknowledgeAsync(
                    group.Key, GroupName, group.Select(g => g.Id).ToArray());
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "خطا در XACK برای stream {Stream}", group.Key);
            }
        }

        ticks.Clear();
        messageIds.Clear();
    }

    /// <summary>استخراج امن isin از یک entry، مستقل از schema.</summary>
    private static string? GetIsinSafe(StreamEntry entry)
    {
        var dict = entry.Values.ToDictionary(x => x.Name.ToString(), x => x.Value);
        if (dict.TryGetValue("isin", out var isinVal) && !isinVal.IsNullOrEmpty)
            return isinVal.ToString();

        if (dict.TryGetValue("payload", out var payloadVal) && !payloadVal.IsNullOrEmpty)
        {
            try
            {
                var arr = MessagePackSerializer.Deserialize<object[]>((byte[])payloadVal!, MsgPackOptions);
                return arr.Length > 0 ? arr[0]?.ToString() : null;
            }
            catch
            {
                return null;
            }
        }

        return null;
    }

    /// <summary>پشتیبانی از schema قدیمی processor.py/market_simulator.py: فیلدهای تخت.</summary>
    private bool TryParseLegacyFlatTick(StreamEntry entry, out IntradayTick? tick)
    {
        tick = null;
        var dict = entry.Values.ToDictionary(x => x.Name.ToString(), x => x.Value);
        if (!dict.TryGetValue("isin", out var isinVal)) return false;
        var isin = isinVal.ToString();
        if (!_symbolIdCache.TryGetValue(isin, out var symbolId)) return false;

        try
        {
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
        catch
        {
            return false;
        }
    }

    /// <summary>پشتیبانی از schema جدید live_market_poller.py: فیلد payload = msgpack([isin, price, volume, buyer_power, ts]).</summary>
    private bool TryParseMsgPackTick(StreamEntry entry, out IntradayTick? tick)
    {
        tick = null;
        var dict = entry.Values.ToDictionary(x => x.Name.ToString(), x => x.Value);
        if (!dict.TryGetValue("payload", out var payloadVal) || payloadVal.IsNullOrEmpty) return false;

        try
        {
            var arr = MessagePackSerializer.Deserialize<object[]>((byte[])payloadVal!, MsgPackOptions);
            if (arr is not { Length: >= 5 }) return false;

            var isin = arr[0]?.ToString() ?? "";
            if (!_symbolIdCache.TryGetValue(isin, out var symbolId)) return false;

            var price = Convert.ToDouble(arr[1]);
            var volume = Convert.ToInt64(arr[2]);
            var buyerPower = Convert.ToSingle(arr[3]);
            var tsMs = Convert.ToInt64(arr[4]);

            // تخمین Buy/Sell از buyerPower — چون poller این اطلاعات را جدا نمی‌فرستد
            var approxBuy = buyerPower < 0 ? 0L : (long)(volume * Math.Min(1.0, buyerPower) / (1.0 + buyerPower));
            var approxSell = buyerPower < 0 ? 0L : volume - approxBuy;

            tick = new IntradayTick
            {
                SymbolId = symbolId,
                Price = price,
                Volume = volume,
                BuyVolume = approxBuy,
                SellVolume = approxSell,
                TradeTimeUtc = DateTimeOffset.FromUnixTimeMilliseconds(tsMs).UtcDateTime
            };
            return true;
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "خطا در decode msgpack از stream:market:ticks");
            return false;
        }
    }

    private async Task RefreshSymbolMapAsync(CancellationToken ct)
    {
        try
        {
            using var scope = _scopeFactory.CreateScope();
            var dbContext = scope.ServiceProvider.GetRequiredService<EyesWiseDbContext>();
            var symbols = await dbContext.Symbols
                .AsNoTracking()
                .Select(s => new { s.Isin, s.Id })
                .ToListAsync(ct);

            var added = 0;
            foreach (var s in symbols)
            {
                if (_symbolIdCache.TryAdd(s.Isin, s.Id))
                    added++;
            }

            if (added > 0)
                _logger.LogInformation("نقشه نمادها رفرش شد. {Count} نماد جدید اضافه شد.", added);
        }
        catch (OperationCanceledException) when (ct.IsCancellationRequested)
        {
            // shutdown
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "خطا در رفرش نقشه نمادها");
        }
    }
}