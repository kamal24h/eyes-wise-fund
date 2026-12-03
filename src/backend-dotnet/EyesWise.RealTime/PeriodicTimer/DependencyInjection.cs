using EyesWise.RealTime.Services;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using StackExchange.Redis;

namespace EyesWise.RealTime;

public static class DependencyInjection
{
    public static IServiceCollection AddRealTimeServices(this IServiceCollection services, IConfiguration configuration)
    {
        var redisConn = configuration.GetConnectionString("Redis") ?? "localhost:6379";

        services.AddSignalR(options =>
            {
                options.EnableDetailedErrors = false;
                options.KeepAliveInterval = TimeSpan.FromSeconds(15);
                options.ClientTimeoutInterval = TimeSpan.FromSeconds(30);
                options.MaximumReceiveMessageSize = 32 * 1024; // حداکثر 32 کیلوبایت برای پیام‌های ورودی کلاینت
            })
            .AddMessagePackProtocol()
            .AddStackExchangeRedis(redisConn, options =>
            {
                options.Configuration.ChannelPrefix = RedisChannel.Literal("EyesWiseFund_SignalR");
                options.Configuration.AbortOnConnectFail = false;
            });

        services.AddHostedService<RedisMarketBroadcaster>();

        return services;
    }
}