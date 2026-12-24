using EyesWise.Infrastructure.Persistence;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace EyesWise.Api.Controllers;

[ApiController, Authorize(Roles = "Admin")]
[Route("api/admin/technical-columns")]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public class TechnicalColumnsController(EyesWiseDbContext db) : ControllerBase
{
    private static readonly HashSet<string> Optional = ["industry", "volume", "float", "eps", "pe", "sectorPe", "cap"];

    private async Task<string[]> ReadHidden(CancellationToken ct)
    {
        var csv = await db.Database.SqlQuery<string>(
            $"SELECT HiddenColumns AS [Value] FROM [Market].[TechnicalDisplay] WHERE Id=1").SingleAsync(ct);
        return csv.Split(',', StringSplitOptions.RemoveEmptyEntries).Where(Optional.Contains).ToArray();
    }

    [HttpGet]
    public Task<string[]> Get(CancellationToken ct) => ReadHidden(ct);

    [AllowAnonymous, HttpGet("~/api/symbols/technical-columns")]
    public Task<string[]> Layout(CancellationToken ct) => ReadHidden(ct);

    [HttpPut]
    public async Task<IActionResult> Save([FromBody] string[] hidden, CancellationToken ct)
    {
        if (hidden.Length > Optional.Count || hidden.Any(key => !Optional.Contains(key)))
            return BadRequest();
        var csv = string.Join(",", hidden.Distinct());
        var rows = await db.Database.ExecuteSqlInterpolatedAsync(
            $"UPDATE [Market].[TechnicalDisplay] SET HiddenColumns={csv} WHERE Id=1", ct);
        return rows == 1 ? NoContent() : Problem();
    }
}
