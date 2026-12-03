using EyesWise.Domain.Entities;

namespace EyesWise.Application.Interfaces;

public interface ITickBulkRepository
{
    Task BulkInsertCandlesAsync(IEnumerable<DailyCandle> candles, CancellationToken ct = default);
    Task BulkInsertTicksAsync(IEnumerable<IntradayTick> ticks, CancellationToken ct = default);
}