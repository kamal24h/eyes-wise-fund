using System.Text.Json;
using EyesWise.Infrastructure.Persistence;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace EyesWise.Api.Controllers;

[ApiController]
[Route("api/commodity")]
public sealed class CommodityController(EyesWiseDbContext db) : ControllerBase
{
    public sealed class Report
    {
        public string Feed { get; set; } = null!;
        public string ScopeKey { get; set; } = null!;
        public int RowNo { get; set; }
        public DateOnly? TradeDay { get; set; }
        public string Symbol { get; set; } = null!;
        public string? Product { get; set; }
        public string? Producer { get; set; }
        public string Details { get; set; } = null!;
        public DateTime UpdatedUtc { get; set; }
    }

    private IQueryable<Report> Reports => db.Database.SqlQueryRaw<Report>(
        "SELECT Feed,ScopeKey,RowNo,TradeDay,Symbol,Product,Producer,Details,UpdatedUtc FROM Commodity.Reports");

    [HttpGet("status")]
    public async Task<IActionResult> Status(CancellationToken ct) => Ok(await Reports
        .GroupBy(r => r.Feed).Select(g => new { feed = g.Key, count = g.Count(),
            lastDay = g.Max(r => r.TradeDay), updatedUtc = g.Max(r => r.UpdatedUtc) }).ToListAsync(ct));

    [HttpGet("{feed}")]
    public async Task<IActionResult> List(string feed, CancellationToken ct, string? q = null,
        string? symbol = null, DateOnly? from = null, DateOnly? to = null, int page = 1, int size = 50)
    {
        if (feed is not ("physical" or "contracts" or "cdc" or "quotes")) return NotFound();
        if (page is < 1 or > 1000000 || size is < 1 or > 200 || from > to || q?.Length > 150 || symbol?.Length > 150)
            return BadRequest();
        var query = Reports.Where(r => r.Feed == feed);
        if (from.HasValue) query = query.Where(r => r.TradeDay >= from.Value);
        if (to.HasValue) query = query.Where(r => r.TradeDay <= to.Value);
        if (!string.IsNullOrWhiteSpace(symbol)) query = query.Where(r => r.Symbol == symbol);
        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = q.Trim();
            query = query.Where(r => r.Symbol.Contains(term) || (r.Product != null && r.Product.Contains(term))
                || (r.Producer != null && r.Producer.Contains(term)));
        }
        var total = await query.CountAsync(ct);
        var rows = await query.OrderByDescending(r => r.TradeDay).ThenBy(r => r.Symbol)
            .ThenBy(r => r.ScopeKey).ThenBy(r => r.RowNo).Skip((page-1)*size).Take(size).ToListAsync(ct);
        return Ok(new { total, page, size, items = rows.Select(r => new {
            r.Symbol, r.Product, r.Producer, r.TradeDay, r.ScopeKey,
            updatedUtc = DateTime.SpecifyKind(r.UpdatedUtc, DateTimeKind.Utc),
            details = JsonSerializer.Deserialize<JsonElement>(r.Details)
        }) });
    }
}
