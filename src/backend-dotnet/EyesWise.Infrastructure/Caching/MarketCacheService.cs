using EyesWise.Application.Interfaces;
using MessagePack;
using Microsoft.Extensions.Logging;
using StackExchange.Redis;
using System.Globalization;

namespace EyesWise.Infrastructure.Caching;

public class MarketCacheService : IMarketCacheService
{
    private readonly IDatabase _db;
    private readonly ILogger<MarketCacheService> _logger;

    private static readonly MessagePackSerializerOptions MsgPackOptions =
        MessagePackSerializerOptions.Standard.WithSecurity(MessagePackSecurity.UntrustedData);

    public MarketCacheService(IConnectionMultiplexer redis, ILogger<MarketCacheService> logger)
    {
        _db = redis.GetDatabase();
        _logger = logger;
    }

    public async Task<LiveSymbolState?> GetLiveStateAsync(string isin, CancellationToken ct = default)
    {
        var entries = await _db.HashGetAllAsync($"symbol:live:{isin}");
        return ParseLiveState(isin, entries);
    }

    public async Task<IReadOnlyList<LiveSymbolState>> GetMarketWatchAsync(
        IEnumerable<string> isins, CancellationToken ct = default)
    {
        var batch = _db.CreateBatch();
        var tasks = isins
            .Select(isin => new { Isin = isin, Task = batch.HashGetAllAsync($"symbol:live:{isin}") })
            .ToList();
        batch.Execute();

        var results = new List<LiveSymbolState>(tasks.Count);
        foreach (var item in tasks)
        {
            var entries = await item.Task;
            var state = ParseLiveState(item.Isin, entries);
            if (state is not null) results.Add(state);
        }
        return results;
    }

    public async Task<SymbolOrderBook?> GetOrderBookAsync(string isin, CancellationToken ct = default)
    {
        var bytes = await _db.HashGetAsync($"symbol:orderbook:{isin}", "data");
        if (bytes.IsNullOrEmpty) return null;

        try
        {
            // Python: msgpack.packb([isin, bids, asks]) — آرایه‌ی ۳ عنصری
            // نکته: SymbolOrderBook باید با [MessagePackObject] و [Key(0..2)] تعریف شده باشد
            // تا با فرمت آرایه‌ای سازگار باشد.
            return MessagePackSerializer.Deserialize<SymbolOrderBook>(
                (byte[])bytes!, MsgPackOptions, ct);
        }
        catch (MessagePackSerializationException ex)
        {
            _logger.LogWarning(ex,
                "خطا در دی‌سریالایز order book برای isin {Isin}؛ احتمالاً SymbolOrderBook با فرمت آرایه‌ای Python سازگار نیست.",
                isin);
            return null;
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "خطای غیرمنتظره در دی‌سریالایز order book برای isin {Isin}", isin);
            return null;
        }
    }

    private static LiveSymbolState? ParseLiveState(string isin, HashEntry[] entries)
    {
        if (entries.Length == 0) return null;

        var dict = entries.ToDictionary(x => x.Name.ToString(), x => x.Value);

        // 1) اگر داده به‌صورت msgpack باینری در فیلد "data" ذخیره شده (poller جدید)
        if (dict.TryGetValue("data", out var dataBytes) && !dataBytes.IsNullOrEmpty)
        {
            try
            {
                var arr = MessagePackSerializer.Deserialize<object[]>(
                    (byte[])dataBytes!, MsgPackOptions);
                if (arr is { Length: >= 5 })
                {
                    return new LiveSymbolState(
                        Isin: arr[0]?.ToString() ?? isin,
                        LastPrice: Convert.ToDouble(arr[1]),
                        Volume: Convert.ToInt64(arr[2]),
                        BuyerPower: Convert.ToSingle(arr[3]),
                        Timestamp: Convert.ToInt64(arr[4])
                    );
                }
            }
            catch (MessagePackSerializationException) { /* fallback به فیلدهای تخت */ }
        }

        // 2) فیلدهای تخت — پشتیبانی از هر دو camelCase و snake_case
        var price = TryGetDouble(dict, "lastPrice", "price");
        if (price is null) return null;

        return new LiveSymbolState(
            Isin: isin,
            LastPrice: price.Value,
            Volume: TryGetLong(dict, "volume") ?? 0,
            BuyerPower: (float)(TryGetDouble(dict, "buyerPower", "buyer_power") ?? 1.0),
            Timestamp: TryGetLong(dict, "ts") ?? 0
        );
    }

    private static double? TryGetDouble(
        Dictionary<string, RedisValue> dict, params string[] keys)
    {
        foreach (var key in keys)
        {
            if (dict.TryGetValue(key, out var v)
                && !v.IsNullOrEmpty
                && double.TryParse(v.ToString(),
                       NumberStyles.Float | NumberStyles.AllowThousands,
                       CultureInfo.InvariantCulture,
                       out var d))
            {
                return d;
            }
        }
        return null;
    }

    private static long? TryGetLong(Dictionary<string, RedisValue> dict, params string[] keys)
    {
        foreach (var key in keys)
        {
            if (dict.TryGetValue(key, out var v)
                && !v.IsNullOrEmpty
                && long.TryParse(v.ToString(), NumberStyles.Integer, CultureInfo.InvariantCulture, out var l))
            {
                return l;
            }
        }
        return null;
    }
}