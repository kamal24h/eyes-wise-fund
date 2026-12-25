using EyesWise.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace EyesWise.Infrastructure.Migrations;

[DbContext(typeof(EyesWiseDbContext))]
[Migration("20261224180000_CommodityReports")]
public class CommodityReports : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.EnsureSchema("Commodity");
        migrationBuilder.Sql("""
            CREATE TABLE Commodity.Reports (
                Feed varchar(16) NOT NULL,
                ScopeKey nvarchar(100) NOT NULL,
                RowNo int NOT NULL,
                TradeDay date NULL,
                Symbol nvarchar(150) NOT NULL,
                Product nvarchar(500) NULL,
                Producer nvarchar(500) NULL,
                Details nvarchar(max) NOT NULL CHECK(ISJSON(Details)=1),
                SourceRow nvarchar(max) NOT NULL CHECK(ISJSON(SourceRow)=1),
                UpdatedUtc datetime2 NOT NULL DEFAULT SYSUTCDATETIME(),
                PRIMARY KEY(Feed,ScopeKey,RowNo)
            );
            CREATE INDEX IX_Reports_Day ON Commodity.Reports(Feed,TradeDay DESC,Symbol);
            """);
    }
    protected override void Down(MigrationBuilder migrationBuilder) =>
        migrationBuilder.DropTable("Reports", "Commodity");
}
