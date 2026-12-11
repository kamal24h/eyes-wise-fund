using MessagePack;

namespace EyesWise.Application.Interfaces;

[MessagePackObject]
public record LiveSymbolState(
    [property: Key(0)] string Isin,
    [property: Key(1)] double LastPrice,
    [property: Key(2)] long Volume,
    [property: Key(3)] float BuyerPower,
    [property: Key(4)] long Timestamp
);

// ⚠️ Python آرایه‌ی ۳ عنصری [count, volume, price] می‌فرستد — نه map
[MessagePackObject]
public record OrderBookLevel(
    [property: Key(0)] int Count,
    [property: Key(1)] long Volume,
    [property: Key(2)] double Price
);

// ⚠️ Python آرایه‌ی ۳ عنصری [isin, bids, asks] می‌فرستد
[MessagePackObject]
public record SymbolOrderBook(
    [property: Key(0)] string Isin,
    [property: Key(1)] List<OrderBookLevel> Bids,
    [property: Key(2)] List<OrderBookLevel> Asks
);

public interface IMarketCacheService
{
    Task<LiveSymbolState?> GetLiveStateAsync(string isin, CancellationToken ct = default);
    Task<IReadOnlyList<LiveSymbolState>> GetMarketWatchAsync(IEnumerable<string> isins, CancellationToken ct = default);
    Task<SymbolOrderBook?> GetOrderBookAsync(string isin, CancellationToken ct = default);
}