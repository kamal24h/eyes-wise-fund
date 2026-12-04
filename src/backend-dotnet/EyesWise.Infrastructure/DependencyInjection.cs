using EyesWise.Application.Interfaces;
using EyesWise.Infrastructure.BackgroundJobs;
using EyesWise.Infrastructure.Caching;
using EyesWise.Infrastructure.Persistence;
using EyesWise.Infrastructure.Repositories; // ✅ فضای نام ریپازیتوری را اضافه کنید
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using StackExchange.Redis;

namespace EyesWise.Infrastructure;

public static class DependencyInjection
{
    public static IServiceCollection AddInfrastructure(this IServiceCollection services, IConfiguration configuration)
    {
        // 1. ثبت SQL Server
        services.AddDbContext<EyesWiseDbContext>(options =>
            options.UseSqlServer(
                configuration.GetConnectionString("DefaultConnection"),
                b => b.MigrationsAssembly(typeof(EyesWiseDbContext).Assembly.FullName)));
        
        //services.AddDbContextPool<EyesWiseDbContext>(options =>
        //    options.UseSqlServer(
        //        configuration.GetConnectionString("DefaultConnection"),
        //        sqlOptions => sqlOptions.EnableRetryOnFailure()
        //        ));

        // 2. ثبت Redis
        var redisConn = configuration.GetConnectionString("Redis") ?? "localhost:6379";
        var redisOptions = ConfigurationOptions.Parse(redisConn);
        redisOptions.AbortOnConnectFail = false;

        services.AddSingleton<IConnectionMultiplexer>(_ => ConnectionMultiplexer.Connect(redisOptions));

        // 3. ثبت سرویس‌های داده و کش
        services.AddScoped<ITickBulkRepository, TickBulkRepository>(); // ✅ خطی که جا افتاده بود
        services.AddSingleton<IMarketCacheService, MarketCacheService>();

        //4. بکگراند جاب
        services.AddHostedService<RedisStreamPersistenceWorker>();
        services.AddHostedService<DailyCandleAggregationWorker>();

        return services;
    }
    //از سایت کدال داده های مربوط به گزارشات مالی شرکتهای بورسی را بردارم از طریق بکند و در فرانت نمایش بدم. به نظرم
}