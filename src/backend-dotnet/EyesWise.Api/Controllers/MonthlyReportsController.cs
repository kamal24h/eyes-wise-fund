using System.ComponentModel.DataAnnotations;
using System.Linq.Expressions;
using System.Text.Json;
using System.Text.RegularExpressions;
using EyesWise.Infrastructure.Persistence;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace EyesWise.Api.Controllers;

[ApiController]
[Route("api/fundamental/monthly-reports")]
public sealed class MonthlyReportsController(EyesWiseDbContext db) : ControllerBase
{
    public sealed record SummaryRow(
        string TracingNo, string Isin, string Ticker, string CompanyName, string Title,
        string PeriodEnd, DateTime? PublishedAt, bool IsCorrection, string ExtractionStatus);

    public sealed record DetailRow(
        string TracingNo, string Isin, string Ticker, string CompanyName, string Title,
        string PeriodEnd, DateTime? PublishedAt, bool IsCorrection, string ExtractionStatus,
        string? ReportUrl, string? ExcelUrl, string? PdfUrl, string? UnitNote, string TablesJson);

    private const string Columns = "r.TracingNo, s.Isin, s.Ticker, s.CompanyName, r.Title, " +
        "r.PeriodEnd, r.PublishedAt, r.IsCorrection, r.ExtractionStatus";
    private const string Source = " FROM [Fundamental].[MonthlyActivityReports] AS r " +
        "INNER JOIN [Market].[Symbols] AS s ON r.SymbolId = s.Id";

    [HttpGet]
    public async Task<IActionResult> List(
        [FromQuery, StringLength(100)] string? search,
        [FromQuery, StringLength(7)] string? month,
        [FromQuery, Range(1, 10000)] int page = 1,
        [FromQuery, Range(1, 100)] int pageSize = 25,
        [FromQuery] string? sort = null,
        [FromQuery] string? direction = null,
        CancellationToken ct = default)
    {
        var query = db.Database.SqlQueryRaw<SummaryRow>("SELECT " + Columns + Source);
        search = search?.Trim().Replace('ي', 'ی').Replace('ى', 'ی').Replace('ك', 'ک');
        if (!string.IsNullOrEmpty(search))
            query = query.Where(r => r.Ticker.Replace("ي", "ی").Replace("ى", "ی").Replace("ك", "ک").Contains(search)
                || r.CompanyName.Replace("ي", "ی").Replace("ى", "ی").Replace("ك", "ک").Contains(search)
                || r.Isin.Contains(search));

        if (!string.IsNullOrWhiteSpace(month))
        {
            if (!Regex.IsMatch(month, @"\A1[34][0-9]{2}/(0[1-9]|1[0-2])\z"))
                return BadRequest(new { message = "ماه شمسی باید به شکل ۱۴۰۵/۰۷ باشد." });
            string prefix = month + "/";
            query = query.Where(r => r.PeriodEnd.StartsWith(prefix));
        }

        if ((sort is not null || direction is not null) &&
            (sort is not ("ticker" or "title" or "periodEnd" or "publishedAt" or "status") ||
                direction is not ("asc" or "desc")))
            return BadRequest(new { message = "ستون یا جهت مرتب‌سازی نامعتبر است." });

        bool descending = direction == "desc";
        var ordered = sort switch
        {
            "ticker" => OrderBy(query, r => r.Ticker, descending),
            "title" => OrderBy(query, r => r.Title, descending),
            "periodEnd" => OrderBy(query, r => r.PeriodEnd, descending),
            "publishedAt" => descending
                ? query.OrderBy(r => r.PublishedAt == null).ThenByDescending(r => r.PublishedAt)
                : query.OrderBy(r => r.PublishedAt == null).ThenBy(r => r.PublishedAt),
            "status" => OrderBy(query, r => r.ExtractionStatus == "source_only", descending),
            _ => query.OrderByDescending(r => r.PeriodEnd).ThenByDescending(r => r.PublishedAt),
        };
        var results = await ordered.ThenByDescending(r => r.TracingNo)
            .Skip((page - 1) * pageSize).Take(pageSize + 1).ToListAsync(ct);
        return Ok(new { items = results.Take(pageSize), page, pageSize, hasMore = results.Count > pageSize });
    }

    private static IOrderedQueryable<SummaryRow> OrderBy<TKey>(
        IQueryable<SummaryRow> query, Expression<Func<SummaryRow, TKey>> key, bool descending) =>
        descending ? query.OrderByDescending(key) : query.OrderBy(key);

    // Resolve one report per exact market symbol, without loading the report tables.
    [HttpPost("latest")]
    public async Task<IActionResult> Latest([FromBody] string[] isins, CancellationToken ct)
    {
        if (isins.Length > 100 || isins.Any(i => string.IsNullOrWhiteSpace(i) || i.Length > 32))
            return BadRequest();
        if (isins.Length == 0) return Ok(Array.Empty<SummaryRow>());

        var codes = JsonSerializer.Serialize(isins.Distinct(StringComparer.Ordinal));
        var results = await db.Database.SqlQuery<SummaryRow>($"""
            SELECT r.TracingNo, s.Isin, s.Ticker, s.CompanyName, r.Title,
                   r.PeriodEnd, r.PublishedAt, r.IsCorrection, r.ExtractionStatus
            FROM [Market].[Symbols] AS s
            CROSS APPLY (
                SELECT TOP (1) m.TracingNo, m.Title, m.PeriodEnd, m.PublishedAt, m.IsCorrection, m.ExtractionStatus
                FROM [Fundamental].[MonthlyActivityReports] AS m
                WHERE m.SymbolId = s.Id
                ORDER BY m.PeriodEnd DESC, m.PublishedAt DESC, m.IsCorrection DESC,
                         LEN(m.TracingNo) DESC, m.TracingNo DESC
            ) AS r
            WHERE s.Isin IN (SELECT [Isin] FROM OPENJSON({codes}) WITH ([Isin] nvarchar(32) '$'))
            """).ToListAsync(ct);
        return Ok(results);
    }

    [HttpGet("{tracingNo}")]
    public async Task<IActionResult> Detail(string tracingNo, CancellationToken ct)
    {
        if (!Regex.IsMatch(tracingNo, @"\A[1-9][0-9]{0,15}\z"))
            return NotFound();

        var report = await db.Database.SqlQueryRaw<DetailRow>("SELECT " + Columns +
            ", r.ReportUrl, r.ExcelUrl, r.PdfUrl, r.UnitNote, r.TablesJson" + Source)
            .SingleOrDefaultAsync(row => row.TracingNo == tracingNo, ct);
        if (report is null)
            return NotFound();

        return Ok(new
        {
            report.TracingNo, report.Isin, report.Ticker, report.CompanyName, report.Title,
            report.PeriodEnd, report.PublishedAt, report.IsCorrection, report.ExtractionStatus,
            report.ReportUrl, report.ExcelUrl, report.PdfUrl, report.UnitNote,
            Tables = JsonSerializer.Deserialize<JsonElement>(report.TablesJson)
        });
    }
}
