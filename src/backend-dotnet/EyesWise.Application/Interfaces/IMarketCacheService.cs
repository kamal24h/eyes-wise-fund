
namespace EyesWise.Application.Interfaces;

public record LiveSymbolState(
    string Isin,
    double LastPrice,
    long Volume,
    float BuyerPower,
    long Timestamp
);

public record OrderBookLevel(
    int Count,
    long Volume,
    double Price
);

public record SymbolOrderBook(
    string Isin,
    List<OrderBookLevel> Bids,
    List<OrderBookLevel> Asks
);

public interface IMarketCacheService
{
    Task<LiveSymbolState?> GetLiveStateAsync(string isin, CancellationToken ct = default);
    Task<IReadOnlyList<LiveSymbolState>> GetMarketWatchAsync(IEnumerable<string> isins, CancellationToken ct = default);
    Task<SymbolOrderBook?> GetOrderBookAsync(string isin, CancellationToken ct = default);
}