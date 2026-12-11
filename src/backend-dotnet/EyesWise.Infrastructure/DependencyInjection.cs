using EyesWise.Application.Interfaces;
using EyesWise.Infrastructure.BackgroundJobs;
using EyesWise.Infrastructure.Caching;
using EyesWise.Infrastructure.Persistence;
using EyesWise.Infrastructure.Repositories;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using StackExchange.Redis;

namespace EyesWise.Infrastructure;

public static class DependencyInjection
{
    public static IServiceCollection AddInfrastructure(this IServiceCollection services, IConfiguration configuration)
    {
        // 1. SQL Server
        services.AddDbContext<EyesWiseDbContext>(options =>
            options.UseSqlServer(
                configuration.GetConnectionString("DefaultConnection"),
                b => b.MigrationsAssembly(typeof(EyesWiseDbContext).Assembly.FullName)));

        // 2. Redis
        var redisConn = configuration.GetConnectionString("Redis") ?? "localhost:6379";
        var redisOptions = ConfigurationOptions.Parse(redisConn);
        redisOptions.AbortOnConnectFail = false;

        services.AddSingleton<IConnectionMultiplexer>(_ => ConnectionMultiplexer.Connect(redisOptions));

        // 3. Data + Cache services
        services.AddScoped<ITickBulkRepository, TickBulkRepository>();
        services.AddSingleton<IMarketCacheService, MarketCacheService>();

        // 4. Background jobs
        services.AddHostedService<RedisStreamPersistenceWorker>();
        services.AddHostedService<DailyCandleAggregationWorker>();

        return services;
    }
    //از سایت کدال داده های مربوط به گزارشات مالی شرکتهای بورسی را بردارم از طریق بکند و در فرانت نمایش بدم. به نظرم
}