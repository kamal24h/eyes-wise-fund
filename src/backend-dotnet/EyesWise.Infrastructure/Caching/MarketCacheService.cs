using EyesWise.Application.Interfaces;
using MessagePack;
using StackExchange.Redis;

namespace EyesWise.Infrastructure.Caching;

public class MarketCacheService : IMarketCacheService
{
    private readonly IDatabase _db;

    public MarketCacheService(IConnectionMultiplexer redis)
    {
        _db = redis.GetDatabase();
    }

    public async Task<LiveSymbolState?> GetLiveStateAsync(string isin, CancellationToken ct = default)
    {
        var entries = await _db.HashGetAllAsync($"symbol:live:{isin}");
        if (entries.Length == 0) return null;

        var dict = entries.ToDictionary(x => x.Name.ToString(), x => x.Value);

        return new LiveSymbolState(
            Isin: isin,
            LastPrice: (double)dict["price"],
            Volume: (long)dict["volume"],
            BuyerPower: (float)dict["buyer_power"],
            Timestamp: (long)dict["ts"]
        );
    }

    public async Task<IReadOnlyList<LiveSymbolState>> GetMarketWatchAsync(IEnumerable<string> isins, CancellationToken ct = default)
    {
        var batch = _db.CreateBatch();
        var tasks = isins.Select(isin => new { Isin = isin, Task = batch.HashGetAllAsync($"symbol:live:{isin}") }).ToList();
        batch.Execute();

        var results = new List<LiveSymbolState>(tasks.Count);
        foreach (var item in tasks)
        {
            var entries = await item.Task;
            if (entries.Length == 0) continue;

            var dict = entries.ToDictionary(x => x.Name.ToString(), x => x.Value);
            results.Add(new LiveSymbolState(
                item.Isin,
                (double)dict["price"],
                (long)dict["volume"],
                (float)dict["buyer_power"],
                (long)dict["ts"]
            ));
        }

        return results;
    }

    public async Task<SymbolOrderBook?> GetOrderBookAsync(string isin, CancellationToken ct = default)
    {
        var bytes = await _db.HashGetAsync($"symbol:orderbook:{isin}", "data");
        if (bytes.IsNullOrEmpty) return null;

        return MessagePackSerializer.Deserialize<SymbolOrderBook>((byte[])bytes!, cancellationToken: ct);
    }

}