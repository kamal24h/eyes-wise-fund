using EyesWise.RealTime.Contracts;
using Microsoft.AspNetCore.SignalR;
using Microsoft.Extensions.Logging;

namespace EyesWise.RealTime.Hubs;

public class MarketHub : Hub<IMarketClient>
{
    private readonly ILogger<MarketHub> _logger;

    public MarketHub(ILogger<MarketHub> logger)
    {
        _logger = logger;
    }

    public override async Task OnConnectedAsync()
    {
        _logger.LogDebug("کلاینت جدید متصل شد: {ConnectionId}", Context.ConnectionId);
        await base.OnConnectedAsync();
    }

    public override async Task OnDisconnectedAsync(Exception? exception)
    {
        if (exception is not null)
        {
            _logger.LogWarning(exception, "اتصال کلاینت {ConnectionId} با خطا قطع شد.", Context.ConnectionId);
        }
        await base.OnDisconnectedAsync(exception);
    }

    /// <summary>
    /// عضویت کاربر در کانال زنده یک نماد خاص
    /// </summary>
    public async Task SubscribeToSymbol(string isin)
    {
        if (!IsValidIsin(isin)) return;

        await Groups.AddToGroupAsync(Context.ConnectionId, GetSymbolGroup(isin));
    }

    /// <summary>
    /// لغو عضویت کاربر هنگام خروج از صفحه نماد
    /// </summary>
    public async Task UnsubscribeFromSymbol(string isin)
    {
        if (!IsValidIsin(isin)) return;

        await Groups.RemoveFromGroupAsync(Context.ConnectionId, GetSymbolGroup(isin));
    }

    /// <summary>
    /// عضویت هم‌زمان در حداکثر 50 نماد برای صفحه دیده‌بان (Watchlist)
    /// </summary>
    public async Task SubscribeToWatchlist(IEnumerable<string> isins)
    {
        if (isins is null) return;

        var validIsins = isins
            .Where(IsValidIsin)
            .Distinct()
            .Take(50);

        var tasks = validIsins.Select(isin =>
            Groups.AddToGroupAsync(Context.ConnectionId, GetSymbolGroup(isin)));

        await Task.WhenAll(tasks);
    }

    /// <summary>
    /// لغو عضویت دسته‌ای از نمادهای دیده‌بان
    /// </summary>
    public async Task UnsubscribeFromWatchlist(IEnumerable<string> isins)
    {
        if (isins is null) return;

        var validIsins = isins
            .Where(IsValidIsin)
            .Distinct()
            .Take(50);

        var tasks = validIsins.Select(isin =>
            Groups.RemoveFromGroupAsync(Context.ConnectionId, GetSymbolGroup(isin)));

        await Task.WhenAll(tasks);
    }

    public static string GetSymbolGroup(string isin) => $"eyeswise_symbol_{isin.Trim().ToUpperInvariant()}";

    private static bool IsValidIsin(string? isin) =>
        !string.IsNullOrWhiteSpace(isin) && isin.Length is >= 10 and <= 16;
}