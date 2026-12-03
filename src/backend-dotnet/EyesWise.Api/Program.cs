using EyesWise.Application.Interfaces;
using EyesWise.Infrastructure.Caching;
using EyesWise.Infrastructure.Persistence;
using EyesWise.Infrastructure.Repositories;
using Microsoft.EntityFrameworkCore;
using StackExchange.Redis;
using Scalar.AspNetCore;

using System.Configuration;
using EyesWise.Api.Hubs;

var builder = WebApplication.CreateBuilder(args);

// Add services to the container.
// Learn more about configuring OpenAPI at https://aka.ms/aspnet/openapi

#region Add CORS
builder.Services.AddCors(options =>
{
    options.AddPolicy("FrontendPolicy", policy =>
    {
        policy.WithOrigins("http://localhost:3000")
              .AllowAnyHeader()
              .AllowAnyMethod()
              .AllowCredentials(); // الزامی برای اتصال SignalR WebSockets
    });
});
#endregion

#region Add Services For Db Configs

builder.Services.AddDbContextPool<EyesWiseDbContext>(options =>
    options.UseSqlServer(
        builder.Configuration.GetConnectionString("DefaultConnection"),
        sqlOptions => sqlOptions.EnableRetryOnFailure()
        ));
#endregion

var redisConn = builder.Configuration.GetConnectionString("Redis") ?? "localhost:6379";
var redisOptions = ConfigurationOptions.Parse(redisConn);
redisOptions.AbortOnConnectFail = false;

builder.Services.AddSingleton<IConnectionMultiplexer>(_ => ConnectionMultiplexer.Connect(redisOptions));

// 3. ثبت سرویس‌های داده و کش
builder.Services.AddScoped<ITickBulkRepository, TickBulkRepository>(); // ✅ خطی که جا افتاده بود
builder.Services.AddSingleton<IMarketCacheService, MarketCacheService>();

builder.Services.AddOpenApi();
builder.Services.AddEndpointsApiExplorer();

builder.Services.AddControllers();

var app = builder.Build();

// ✅ اعمال خودکار Migration و تزریق داده‌های اولیه هنگام بالا آمدن سرور
await app.Services.InitializeDatabaseAsync();

// Configure the HTTP request pipeline.
if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();           // serves the OpenAPI document at /openapi/v1.json
    app.MapScalarApiReference(); // interactive UI at /scalar
}

app.UseCors("FrontendPolicy");

app.UseHttpsRedirection();

//app.UseAuthorization();

app.MapControllers();

app.MapHub<MarketHub>("/hubs/market");

app.Run();