using EyesWise.Application.Interfaces;
using EyesWise.Infrastructure.Persistence;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace EyesWise.Api.Controllers;

// DTO منطبق با اینترفیس CandleData در فرانت‌اند Next.js
public record CandleResponseDto(
    string Time,
    double Open,
    double High,
    double Low,
    double Close,
    long Volume
);

[ApiController]
[Route("api/[controller]")]
public class SymbolsController : ControllerBase
{
    private readonly EyesWiseDbContext _dbContext;
    private readonly IMarketCacheService _cacheService;

    public SymbolsController(EyesWiseDbContext dbContext, IMarketCacheService cacheService)
    {
        _dbContext = dbContext;
        _cacheService = cacheService;
    }
    
    // 1. دریافت لیست نمادهای فعال (مناسب برای جستجو و کش سمت کلاینت)
    [HttpGet]
    public async Task<IActionResult> GetAllSymbols([FromQuery] string? search, CancellationToken ct)
    {
        var query = _dbContext.Symbols
            .AsNoTracking()
            .Where(s => s.IsActive);

        if (!string.IsNullOrWhiteSpace(search))
        {
            query = query.Where(s => s.Ticker.Contains(search) || s.CompanyName.Contains(search));
        }

        var symbols = await query
            .OrderBy(s => s.Ticker)
            .Select(s => new
            {
                s.Id,
                s.Isin,
                s.Ticker,
                s.CompanyName,
                s.SectorId
            })
            .Take(100)
            .ToListAsync(ct);

        return Ok(symbols);
    }
    
    // 2. دریافت اطلاعات کامل یک نماد + آخرین وضعیت زنده + 5 مظنه خرید و فروش از Redis
    [HttpGet("industry-groups")]
    public async Task<IActionResult> GetIndustryGroups(CancellationToken ct)
        => Ok(await _dbContext.IndustryGroups.AsNoTracking()
            .OrderBy(g => g.SectorName).ThenBy(g => g.SectorId).ToListAsync(ct));
    [HttpGet("overview")]
    public async Task<IActionResult> GetOverview(CancellationToken ct)
    {
        var symbols = await _dbContext.Symbols.AsNoTracking()
            .Where(s => s.IsActive).OrderBy(s => s.Ticker)
            .Select(s => new { s.Id, s.Isin, s.Ticker, s.CompanyName, s.SectorId,
                s.SectorName, s.BaseVolume, s.TotalShares, s.EstimatedEps, s.FreeFloatPercent, s.SectorPe })
            .ToListAsync(ct);
        var ticks = new List<LiveSymbolState>(symbols.Count);
        foreach (var batch in symbols.Select(s => s.Isin).Chunk(50))
        {
            ct.ThrowIfCancellationRequested();
            ticks.AddRange(await _cacheService.GetMarketWatchAsync(batch, ct));
        }
        return Ok(new { symbols, ticks });
    }

    [HttpGet("{isin}")]
    public async Task<IActionResult> GetSymbolDetails(string isin, CancellationToken ct)
    {
        var symbol = await _dbContext.Symbols
            .AsNoTracking()
            .FirstOrDefaultAsync(s => s.Isin == isin, ct);

        if (symbol is null)
            return NotFound(new { Message = "نماد مورد نظر یافت نشد." });

        // اجرای هم‌زمان دو کوئری سبک Redis برای حداقل تاخیر
        var liveStateTask = _cacheService.GetLiveStateAsync(isin, ct);
        var orderBookTask = _cacheService.GetOrderBookAsync(isin, ct);

        await Task.WhenAll(liveStateTask, orderBookTask);

        return Ok(new
        {
            Info = symbol,
            Live = await liveStateTask,
            OrderBook = await orderBookTask
        });
    }

    // 3. دریافت وضعیت لحظه‌ای لیست دیده‌بان (Watchlist) به صورت یکجا از Redis
    [HttpPost("watchlist")]
    public async Task<IActionResult> GetWatchlist([FromBody] List<string> isins, CancellationToken ct)
    {
        if (isins is null || isins.Count == 0)
            return Ok(Array.Empty<LiveSymbolState>());

        // محدود کردن تعداد نمادها در هر درخواست برای جلوگیری از فشار غیرمجاز
        var distinctIsins = isins.Distinct().Take(50);
        var liveStates = await _cacheService.GetMarketWatchAsync(distinctIsins, ct);

        return Ok(liveStates);
    }

    // 4. دریافت تاریخچه کندل‌های روزانه یک نماد برای رسم نمودار تکنیکال
    [HttpGet("{isin}/candles")]
    public async Task<IActionResult> GetSymbolCandles(string isin, [FromQuery] int days = 365, CancellationToken ct = default)
    {
        // محدود کردن بازه درخواستی بین 10 روز تا 10 سال (3650 روز)
        var safeDays = Math.Clamp(days, 10, 3650);
        var fromDate = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(-safeDays));

        // 1. پیدا کردن شناسه عددی نماد (SymbolId)
        var symbolId = await _dbContext.Symbols
            .AsNoTracking()
            .Where(s => s.Isin == isin)
            .Select(s => (int?)s.Id)
            .FirstOrDefaultAsync(ct);

        if (symbolId is null)
            return NotFound(new { Message = "نماد مورد نظر یافت نشد." });

        // 2. خواندن بهینه کندل‌ها با استفاده از ایندکس ترکیبی (SymbolId, TradeDate) و Columnstore
        var rawCandles = await _dbContext.DailyCandles
            .AsNoTracking()
            .Where(c => c.SymbolId == symbolId.Value && c.TradeDate >= fromDate)
            .OrderBy(c => c.TradeDate) // الزامی: Lightweight Charts داده‌های مرتب صعودی می‌خواهد
            .Select(c => new
            {
                c.TradeDate,
                c.Open,
                c.High,
                c.Low,
                c.Close,
                c.Volume
            })
            .ToListAsync(ct);

        // 3. فرمت‌دهی تاریخ به استاندارد ISO (yyyy-MM-dd) مورد نیاز TradingView
        var response = rawCandles.Select(c => new CandleResponseDto(
            Time: c.TradeDate.ToString("yyyy-MM-dd"),
            Open: c.Open,
            High: c.High,
            Low: c.Low,
            Close: c.Close,
            Volume: c.Volume
        ));

        return Ok(response);
    }

}