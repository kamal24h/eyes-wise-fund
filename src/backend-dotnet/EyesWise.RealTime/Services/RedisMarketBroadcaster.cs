using System.Collections.Concurrent;
using EyesWise.RealTime.Contracts;
using EyesWise.RealTime.Hubs;
using MessagePack;
using Microsoft.AspNetCore.SignalR;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using StackExchange.Redis;

namespace EyesWise.RealTime.Services;

public class RedisMarketBroadcaster : BackgroundService
{
    private readonly IConnectionMultiplexer _redis;
    private readonly IHubContext<MarketHub, IMarketClient> _hubContext;
    private readonly ILogger<RedisMarketBroadcaster> _logger;

    private readonly ConcurrentDictionary<string, MarketTickDto> _latestTicks = new();
    private readonly ConcurrentDictionary<string, OrderBookDto> _latestOrderBooks = new();

    private static readonly TimeSpan BroadcastInterval = TimeSpan.FromMilliseconds(250);
    private static readonly TimeSpan OrderBookRetention = TimeSpan.FromMinutes(2);
    private readonly ConcurrentDictionary<string, DateTime> _orderBookLastSeenUtc = new();

    private const string PubSubChannelName = "market:updates";
    private const string OrderBookChannelName = "market:orderbook";

    private static readonly MessagePackSerializerOptions MsgPackOptions =
        MessagePackSerializerOptions.Standard.WithSecurity(MessagePackSecurity.UntrustedData);

    public RedisMarketBroadcaster(
        IConnectionMultiplexer redis,
        IHubContext<MarketHub, IMarketClient> hubContext,
        ILogger<RedisMarketBroadcaster> logger)
    {
        _redis = redis;
        _hubContext = hubContext;
        _logger = logger;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var subscriber = _redis.GetSubscriber();
        var channel = RedisChannel.Literal(PubSubChannelName);
        var obChannel = RedisChannel.Literal(OrderBookChannelName);

        await subscriber.SubscribeAsync(channel, (_, message) =>
        {
            if (message.IsNullOrEmpty) return;
            try
            {
                
                // byte[] rawBytes = message!;
                // var tick = MessagePackSerializer.Deserialize<MarketTickDto>(rawBytes, cancellationToken: stoppingToken);

                // جایگزینی آخرین تیک نماد (Conflation)

                var tick = MessagePackSerializer.Deserialize<MarketTickDto>(
                    (byte[])message!, MsgPackOptions, stoppingToken);
                _latestTicks[tick.Isin] = tick;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "خطا در بازگشایی MarketTick از کانال {Channel}", PubSubChannelName);
            }
        });

        await subscriber.SubscribeAsync(obChannel, (_, message) =>
        {
            if (message.IsNullOrEmpty) return;
            try
            {
                var ob = MessagePackSerializer.Deserialize<OrderBookDto>(
                    (byte[])message!, MsgPackOptions, stoppingToken);
                _latestOrderBooks[ob.Isin] = ob;
                _orderBookLastSeenUtc[ob.Isin] = DateTime.UtcNow;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "خطا در بازگشایی OrderBook");
            }
        });

        _logger.LogInformation(
            "سرویس پخش زنده بازار (RedisMarketBroadcaster) متصل به کانال {Channel} فعال شد.",
            PubSubChannelName);

        using var timer = new PeriodicTimer(BroadcastInterval);

        try
        {
            while (await timer.WaitForNextTickAsync(stoppingToken))
            {
                // 1) ارسال تیک‌ها (conflation: آخرین تیک هر نماد)
                if (!_latestTicks.IsEmpty)
                {
                    var keys = _latestTicks.Keys.ToArray();
                    var sendTasks = new List<Task>(keys.Length);

                    foreach (var isin in keys)
                    {
                        if (_latestTicks.TryRemove(isin, out var tick))
                        {
                            var groupName = MarketHub.GetSymbolGroup(isin);
                            sendTasks.Add(_hubContext.Clients.Group(groupName).ReceiveTick(tick));
                        }
                    }

                    if (sendTasks.Count > 0)
                        await Task.WhenAll(sendTasks);
                }

                // 2) ارسال OrderBook (فقط به‌روزرسانی‌های جدید + پاکسازی کلیدهای کهنه)
                if (!_latestOrderBooks.IsEmpty)
                {
                    var now = DateTime.UtcNow;
                    var obSendTasks = new List<Task>();

                    foreach (var isin in _latestOrderBooks.Keys.ToArray())
                    {
                        if (_orderBookLastSeenUtc.TryGetValue(isin, out var lastSeen)
                            && now - lastSeen <= OrderBookRetention
                            && _latestOrderBooks.TryRemove(isin, out var ob))
                        {
                            var groupName = MarketHub.GetSymbolGroup(isin);
                            obSendTasks.Add(_hubContext.Clients.Group(groupName).ReceiveOrderBook(ob));
                        }
                        else
                        {
                            // پاکسازی
                            _latestOrderBooks.TryRemove(isin, out _);
                            _orderBookLastSeenUtc.TryRemove(isin, out _);
                        }
                    }

                    if (obSendTasks.Count > 0)
                        await Task.WhenAll(obSendTasks);
                }
            }
        }
        catch (OperationCanceledException)
        {
            // توقف عادی هنگام خاموش شدن سرور
        }
        finally
        {
            try
            {
                await subscriber.UnsubscribeAsync(channel);
                await subscriber.UnsubscribeAsync(obChannel);
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "خطا در Unsubscribe از کانال‌های Redis در هنگام shutdown");
            }
        }
    }
}