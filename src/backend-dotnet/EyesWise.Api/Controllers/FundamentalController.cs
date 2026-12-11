using EyesWise.Infrastructure.Persistence;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace EyesWise.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class FundamentalController : ControllerBase
{
    private readonly EyesWiseDbContext _dbContext;
    private readonly IHttpClientFactory _httpClientFactory;
    private readonly ILogger<FundamentalController> _logger;
    private const string AnalyticsClientName = "analytics";

    public FundamentalController(
        EyesWiseDbContext dbContext,
        IHttpClientFactory httpClientFactory,
        ILogger<FundamentalController> logger)
    {
        _dbContext = dbContext;
        _httpClientFactory = httpClientFactory;
        _logger = logger;
    }

    [HttpGet("reports")]
    public async Task<IActionResult> GetFinancialReports(
        [FromQuery] string? search,
        [FromQuery] int? fiscalYear,
        [FromQuery] int? periodMonths,
        CancellationToken ct)
    {
        var query = _dbContext.FinancialReports
            .AsNoTracking()
            .Include(r => r.Symbol)
            .AsQueryable();

        if (!string.IsNullOrWhiteSpace(search))
            query = query.Where(r =>
                r.Symbol.Ticker.Contains(search) || r.Symbol.CompanyName.Contains(search));

        if (fiscalYear.HasValue)
            query = query.Where(r => r.FiscalYear == fiscalYear.Value);

        if (periodMonths.HasValue)
            query = query.Where(r => (int)r.PeriodMonths == periodMonths.Value);

        var reports = await query
            .OrderByDescending(r => r.PublishDate)
            .Take(100)
            .Select(r => new
            {
                r.Id,
                r.Symbol.Isin,
                r.Symbol.Ticker,
                r.Symbol.CompanyName,
                r.FiscalYear,
                PeriodMonths = (int)r.PeriodMonths,
                r.IsAudited,
                PublishDate = r.PublishDate.ToString("yyyy-MM-dd"),
                r.Revenue,
                r.GrossProfit,
                r.OperatingProfit,
                r.NetProfit,
                r.Eps,
                r.TotalAssets,
                r.TotalLiabilities,
                r.ShareholdersEquity,
                // محاسبه نسبت‌های بنیادی در سطح کوئری
                NetProfitMargin = r.Revenue > 0
                    ? Math.Round((double)(r.NetProfit / r.Revenue) * 100, 2) : 0,
                Roe = r.ShareholdersEquity > 0
                    ? Math.Round((double)(r.NetProfit / r.ShareholdersEquity) * 100, 2) : 0
            })
            .ToListAsync(ct);

        return Ok(reports);
    }

    [HttpGet("{isin}")]
    public async Task<IActionResult> GetSymbolFundamental(
        string isin,
        [FromQuery] bool refresh,
        CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(isin))
            return BadRequest(new { Message = "ISIN is required." });

        var client = _httpClientFactory.CreateClient(AnalyticsClientName);
        var analyticsBaseUrl = Environment.GetEnvironmentVariable("ANALYTICS_SERVICE_URL")
                               ?? "http://analytics:8000";
        var url = $"{analyticsBaseUrl.TrimEnd('/')}/api/fundamentals/{Uri.EscapeDataString(isin)}?refresh={refresh.ToString().ToLowerInvariant()}";

        HttpResponseMessage response;
        try
        {
            response = await client.GetAsync(url, ct);
        }
        catch (HttpRequestException ex)
        {
            _logger.LogWarning(ex, "Analytics service unavailable for {Isin}", isin);
            return StatusCode(502, new { Message = "سرویس تحلیل در دسترس نیست." });
        }
        catch (TaskCanceledException ex) when (!ct.IsCancellationRequested)
        {
            _logger.LogWarning(ex, "Analytics service timeout for {Isin}", isin);
            return StatusCode(504, new { Message = "سرویس تحلیل پاسخ نداد (timeout)." });
        }

        if (response.StatusCode == System.Net.HttpStatusCode.NotFound)
            return NotFound(new { Message = $"نماد {isin} یافت نشد." });

        if (!response.IsSuccessStatusCode)
        {
            var err = await response.Content.ReadAsStringAsync(ct);
            _logger.LogWarning("Analytics returned {Status}: {Body}", (int)response.StatusCode, err);
            return StatusCode((int)response.StatusCode, new { Message = "خطا در دریافت داده از سرویس تحلیل.", Detail = err });
        }

        var json = await response.Content.ReadAsStringAsync(ct);
        return Content(json, "application/json");
    }
}