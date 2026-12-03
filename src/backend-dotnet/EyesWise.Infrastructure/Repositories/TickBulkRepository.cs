using EyesWise.Application.Interfaces;
using EyesWise.Domain.Entities;
using Microsoft.Data.SqlClient;
using Microsoft.Extensions.Configuration;
using System.Data;

namespace EyesWise.Infrastructure.Repositories;

public class TickBulkRepository : ITickBulkRepository
{
    private readonly string _connectionString;

    public TickBulkRepository(IConfiguration configuration)
    {
        _connectionString = configuration.GetConnectionString("DefaultConnection")
            ?? throw new InvalidOperationException("Connection string not found.");
    }

    public async Task BulkInsertCandlesAsync(IEnumerable<DailyCandle> candles, CancellationToken ct = default)
    {
        var table = new DataTable();
        table.Columns.Add("SymbolId", typeof(int));
        table.Columns.Add("TradeDate", typeof(DateOnly));
        table.Columns.Add("Open", typeof(double));
        table.Columns.Add("High", typeof(double));
        table.Columns.Add("Low", typeof(double));
        table.Columns.Add("Close", typeof(double));
        table.Columns.Add("FinalPrice", typeof(double));
        table.Columns.Add("Volume", typeof(long));
        table.Columns.Add("Value", typeof(decimal));
        table.Columns.Add("TradeCount", typeof(int));

        foreach (var c in candles)
        {
            table.Rows.Add(c.SymbolId, c.TradeDate, c.Open, c.High, c.Low, c.Close, c.FinalPrice, c.Volume, c.Value, c.TradeCount);
        }

        if (table.Rows.Count == 0) return;

        await using var connection = new SqlConnection(_connectionString);
        await connection.OpenAsync(ct);

        using var bulkCopy = new SqlBulkCopy(connection, SqlBulkCopyOptions.TableLock, null)
        {
            DestinationTableName = "[History].[DailyCandles]",
            BatchSize = 5000,
            BulkCopyTimeout = 60
        };

        foreach (DataColumn col in table.Columns)
        {
            bulkCopy.ColumnMappings.Add(col.ColumnName, col.ColumnName);
        }

        await bulkCopy.WriteToServerAsync(table, ct);
    }

    public async Task BulkInsertTicksAsync(IEnumerable<IntradayTick> ticks, CancellationToken ct = default)
    {
        var table = new DataTable();
        table.Columns.Add("SymbolId", typeof(int));
        table.Columns.Add("Price", typeof(double));
        table.Columns.Add("Volume", typeof(long));
        table.Columns.Add("BuyVolume", typeof(long));
        table.Columns.Add("SellVolume", typeof(long));
        table.Columns.Add("TradeTimeUtc", typeof(DateTime));

        foreach (var t in ticks)
        {
            table.Rows.Add(t.SymbolId, t.Price, t.Volume, t.BuyVolume, t.SellVolume, t.TradeTimeUtc);
        }

        if (table.Rows.Count == 0) return;

        await using var connection = new SqlConnection(_connectionString);
        await connection.OpenAsync(ct);

        using var bulkCopy = new SqlBulkCopy(connection, SqlBulkCopyOptions.TableLock, null)
        {
            DestinationTableName = "[History].[IntradayTicks]",
            BatchSize = 5000,
            BulkCopyTimeout = 60
        };

        foreach (DataColumn col in table.Columns)
        {
            bulkCopy.ColumnMappings.Add(col.ColumnName, col.ColumnName);
        }

        await bulkCopy.WriteToServerAsync(table, ct);
    }
}