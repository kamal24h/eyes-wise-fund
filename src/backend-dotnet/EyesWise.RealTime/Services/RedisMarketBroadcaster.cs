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
    private static readonly TimeSpan BroadcastInterval = TimeSpan.FromMilliseconds(250);
    private const string PubSubChannelName = "market:updates";
    private readonly ConcurrentDictionary<string, OrderBookDto> _latestOrderBooks = new();
    private const string OrderBookChannelName = "market:orderbook";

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
                byte[] rawBytes = message!;
                var tick = MessagePackSerializer.Deserialize<MarketTickDto>(rawBytes, cancellationToken: stoppingToken);

                // جایگزینی آخرین تیک نماد (Conflation)
                _latestTicks[tick.Isin] = tick;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "خطا در بازگشایی بسته باینری MessagePack از کانال {Channel}", PubSubChannelName);
            }
        });

        await subscriber.SubscribeAsync(obChannel, (_, message) =>
        {
            if (message.IsNullOrEmpty) return;
            try
            {
                var ob = MessagePackSerializer.Deserialize<OrderBookDto>((byte[])message!, cancellationToken: stoppingToken);
                _latestOrderBooks[ob.Isin] = ob;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "خطا در بازگشایی بسته OrderBook");
            }
        });

        _logger.LogInformation("سرویس پخش زنده بازار (RedisMarketBroadcaster) متصل به کانال {Channel} فعال شد.", PubSubChannelName);

        using var timer = new PeriodicTimer(BroadcastInterval);

        try
        {
            while (await timer.WaitForNextTickAsync(stoppingToken))
            {
                if (_latestTicks.IsEmpty) continue;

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

                foreach (var isin in _latestOrderBooks.Keys.ToArray())
                {
                    if (_latestOrderBooks.TryRemove(isin, out var ob))
                    {
                        var groupName = MarketHub.GetSymbolGroup(isin);
                        sendTasks.Add(_hubContext.Clients.Group(groupName).ReceiveOrderBook(ob));
                    }
                }

                if (sendTasks.Count > 0)
                {
                    await Task.WhenAll(sendTasks);
                }
            }
        }
        catch (OperationCanceledException)
        {
            // توقف عادی هنگام خاموش شدن سرور
        }
        finally
        {
            await subscriber.UnsubscribeAsync(channel);
        }
    }
}