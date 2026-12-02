using EyesWise.Application.Interfaces;
using EyesWise.Infrastructure.Persistence;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace EyesWise.Api.Controllers;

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

    // 2. دریافت اطلاعات کامل یک نماد + آخرین وضعیت زنده از Redis
    [HttpGet("{isin}")]
    public async Task<IActionResult> GetSymbolDetails(string isin, CancellationToken ct)
    {
        var symbol = await _dbContext.Symbols
            .AsNoTracking()
            .FirstOrDefaultAsync(s => s.Isin == isin, ct);

        if (symbol is null)
            return NotFound(new { Message = "نماد مورد نظر یافت نشد." });

        // خواندن آخرین قیمت و قدرت خریدار از Redis Hash در کمتر از 1 میلی‌ثانیه
        var liveState = await _cacheService.GetLiveStateAsync(isin, ct);

        return Ok(new
        {
            Info = symbol,
            Live = liveState // اگر بازار بسته باشد یا دیتایی در Redis نباشد، null برمی‌گردد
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
}