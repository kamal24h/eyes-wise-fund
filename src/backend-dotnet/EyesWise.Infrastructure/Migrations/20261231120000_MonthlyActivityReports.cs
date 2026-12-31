using EyesWise.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace EyesWise.Infrastructure.Migrations;

// Owned by migrations; written by Python and queried through EF's unmapped SQL projection.
[DbContext(typeof(EyesWiseDbContext))]
[Migration("20261231120000_MonthlyActivityReports")]
public sealed class MonthlyActivityReports : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.EnsureSchema("Fundamental");
        migrationBuilder.Sql("""
            CREATE TABLE [Fundamental].[MonthlyActivityReports] (
                TracingNo varchar(16) NOT NULL PRIMARY KEY,
                SymbolId int NOT NULL REFERENCES [Market].[Symbols](Id),
                Title nvarchar(500) NOT NULL,
                PeriodEnd varchar(10) NOT NULL,
                PublishedAt datetime2(0) NULL,
                IsCorrection bit NOT NULL,
                ReportUrl nvarchar(2048) NULL,
                ExcelUrl nvarchar(2048) NULL,
                PdfUrl nvarchar(2048) NULL,
                ExtractionStatus varchar(16) NOT NULL CHECK (ExtractionStatus IN ('tables', 'source_only')),
                TablesJson nvarchar(max) NOT NULL CHECK (ISJSON(TablesJson) = 1),
                UnitNote nvarchar(200) NULL
            );
            CREATE INDEX IX_MonthlyActivityReports_Period ON [Fundamental].[MonthlyActivityReports]
                (PeriodEnd DESC, PublishedAt DESC, TracingNo DESC);
            CREATE INDEX IX_MonthlyActivityReports_Symbol ON [Fundamental].[MonthlyActivityReports] (SymbolId);
            """);
    }

    protected override void Down(MigrationBuilder migrationBuilder) =>
        migrationBuilder.DropTable("MonthlyActivityReports", "Fundamental");
}
