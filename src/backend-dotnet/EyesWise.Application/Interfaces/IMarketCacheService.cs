
namespace EyesWise.Application.Interfaces;

public record LiveSymbolState(
    string Isin,
    double LastPrice,
    long Volume,
    float BuyerPower,
    long Timestamp
);

public interface IMarketCacheService
{
    Task<LiveSymbolState?> GetLiveStateAsync(string isin, CancellationToken ct = default);
    Task<IReadOnlyList<LiveSymbolState>> GetMarketWatchAsync(IEnumerable<string> isins, CancellationToken ct = default);
}