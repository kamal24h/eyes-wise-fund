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
        public string? SortText { get; set; }
        public double? SortNumber { get; set; }
    }

    private IQueryable<Report> Reports => ReportQuery("NULL", "NULL");

    private IQueryable<Report> ReportQuery(string textExpression, string numberExpression) => db.Database.SqlQueryRaw<Report>(
        "SELECT Feed,ScopeKey,RowNo,TradeDay,Symbol,Product,Producer,Details,UpdatedUtc," +
        $"CAST({textExpression} AS nvarchar(4000)) AS SortText, CAST({numberExpression} AS float) AS SortNumber FROM Commodity.Reports");

    // SQL fragments are derived only from these fixed keys, never from unchecked input.
    private static string? SortExpression(string feed, string key) => (feed, key) switch
    {
        ("physical" or "cdc", "date") => "DATEDIFF(day,'19000101',TradeDay)",
        ("contracts" or "quotes", "date") => "DATEDIFF_BIG(millisecond,'19700101',UpdatedUtc)",
        ("physical", "premium") => "CASE WHEN TRY_CONVERT(float,JSON_VALUE(Details,'$.base'))>0 AND TRY_CONVERT(float,JSON_VALUE(Details,'$.volume'))>0 " +
            "THEN 100*(TRY_CONVERT(float,JSON_VALUE(Details,'$.price'))/NULLIF(TRY_CONVERT(float,JSON_VALUE(Details,'$.base')),0)-1) END",
        ("physical", "price" or "base" or "high" or "low" or "supply" or "demand" or "volume" or "value") or
        ("cdc", "price" or "volume" or "low" or "high") or
        ("contracts", "online" or "contractId") or
        ("quotes", "bid" or "bidVolume" or "ask" or "askVolume" or "last") =>
            $"TRY_CONVERT(float,NULLIF(JSON_VALUE(Details,'$.{key}'),''))",
        _ => null
    };

    private static string? TextExpression(string feed, string key) => (feed, key) switch
    {
        (_, "symbol") => "NULLIF(Symbol,'')",
        (_, "product") => "NULLIF(Product,'')",
        ("physical", "producer") => "NULLIF(Producer,'')",
        ("quotes", "scope") => "NULLIF(ScopeKey,'')",
        ("physical", "currency" or "unit" or "contract" or "seller" or "hall" or "delivery") or
        ("contracts", "contractId") => $"NULLIF(JSON_VALUE(Details,'$.{key}'),'')",
        _ => null
    };

    [HttpGet("status")]
    public async Task<IActionResult> Status(CancellationToken ct) => Ok(await Reports
        .GroupBy(r => r.Feed).Select(g => new { feed = g.Key, count = g.Count(),
            lastDay = g.Max(r => r.TradeDay), updatedUtc = g.Max(r => r.UpdatedUtc) }).ToListAsync(ct));

    [HttpGet("{feed}")]
    public async Task<IActionResult> List(string feed, CancellationToken ct, string? q = null,
        string? symbol = null, DateOnly? from = null, DateOnly? to = null, int page = 1, int size = 50,
        string? sort = null, string? direction = null)
    {
        if (feed is not ("physical" or "contracts" or "cdc" or "quotes")) return NotFound();
        if (page is < 1 or > 1000000 || size is < 1 or > 200 || from > to || q?.Length > 150 || symbol?.Length > 150)
            return BadRequest();
        var number = sort is null ? null : SortExpression(feed, sort);
        var text = sort is null ? null : TextExpression(feed, sort);
        if ((sort is not null || direction is not null) &&
            ((number is null && text is null) || direction is not ("asc" or "desc"))) return BadRequest();
        var query = ReportQuery(text ?? "NULL", number ?? "NULL").Where(r => r.Feed == feed);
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
        var desc = direction == "desc";
        var order = query.OrderByDescending(r => r.TradeDay);
        if (number is not null && text is not null)
        {
            order = query.OrderBy(r => r.SortNumber == null && r.SortText == null).ThenBy(r => r.SortNumber == null);
            order = desc ? order.ThenByDescending(r => r.SortNumber).ThenByDescending(r => r.SortText)
                : order.ThenBy(r => r.SortNumber).ThenBy(r => r.SortText);
        }
        else if (number is not null)
        {
            order = query.OrderBy(r => r.SortNumber == null);
            order = desc ? order.ThenByDescending(r => r.SortNumber) : order.ThenBy(r => r.SortNumber);
        }
        else if (text is not null)
        {
            order = query.OrderBy(r => r.SortText == null);
            order = desc ? order.ThenByDescending(r => r.SortText) : order.ThenBy(r => r.SortText);
        }
        var rows = await order.ThenBy(r => r.Symbol).ThenByDescending(r => r.TradeDay)
            .ThenBy(r => r.ScopeKey).ThenBy(r => r.RowNo).Skip((page-1)*size).Take(size).ToListAsync(ct);
        return Ok(new { total, page, size, items = rows.Select(r => new {
            r.Symbol, r.Product, r.Producer, r.TradeDay, r.ScopeKey,
            updatedUtc = DateTime.SpecifyKind(r.UpdatedUtc, DateTimeKind.Utc),
            details = JsonSerializer.Deserialize<JsonElement>(r.Details)
        }) });
    }
}
