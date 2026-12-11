using EyesWise.Infrastructure.Persistence;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace EyesWise.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class FundamentalController : ControllerBase
{
    private readonly EyesWiseDbContext _dbContext;

    public FundamentalController(EyesWiseDbContext dbContext)
    {
        _dbContext = dbContext;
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
        {
            query = query.Where(r =>
                r.Symbol.Ticker.Contains(search) ||
                r.Symbol.CompanyName.Contains(search));
        }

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
                r.ShareholdersEquity,
                // محاسبه نسبت‌های بنیادی در سطح کوئری
                NetProfitMargin = r.Revenue > 0
                    ? Math.Round((double)(r.NetProfit / r.Revenue) * 100, 2)
                    : 0,
                Roe = r.ShareholdersEquity > 0
                    ? Math.Round((double)(r.NetProfit / r.ShareholdersEquity) * 100, 2)
                    : 0
            })
            .ToListAsync(ct);

        return Ok(reports);
    }

    [HttpGet("{isin}")]
    public async Task<IActionResult> GetSymbolFundamental(
        string isin,
        [FromQuery] bool refresh,
        [FromServices] IHttpClientFactory httpClientFactory,
        CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(isin))
            return BadRequest("ISIN is required.");

        var client = httpClientFactory.CreateClient();
        client.Timeout = TimeSpan.FromSeconds(30);

        var analyticsBaseUrl = Environment.GetEnvironmentVariable("ANALYTICS_SERVICE_URL")
                            ?? "http://analytics:8000";

        var url = $"{analyticsBaseUrl.TrimEnd('/')}/api/fundamentals/{Uri.EscapeDataString(isin)}?refresh={refresh.ToString().ToLowerInvariant()}";
        var response = await client.GetAsync(url, ct);

        if (!response.IsSuccessStatusCode)
            return StatusCode((int)response.StatusCode, await response.Content.ReadAsStringAsync(ct));

        var json = await response.Content.ReadAsStringAsync(ct);
        return Content(json, "application/json");
    }

}