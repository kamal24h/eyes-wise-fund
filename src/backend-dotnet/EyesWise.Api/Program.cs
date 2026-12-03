using EyesWise.Application.Interfaces;
using EyesWise.Infrastructure;
using EyesWise.Infrastructure.Caching;
using EyesWise.Infrastructure.Persistence;
using EyesWise.Infrastructure.Repositories;
using EyesWise.RealTime;
using EyesWise.RealTime.Hubs;
using Microsoft.EntityFrameworkCore;
using Scalar.AspNetCore;
using StackExchange.Redis;
using DependencyInjection = EyesWise.Infrastructure.DependencyInjection;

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

//DependencyInjection.AddInfrastructure(builder.Services, builder.Configuration);
builder.Services.AddInfrastructure(builder.Configuration);
builder.Services.AddRealTimeServices(builder.Configuration);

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

app.MapHub<MarketHub>("/hubs/market");

app.UseHttpsRedirection();

app.UseAuthorization();

app.MapControllers();

app.Run();