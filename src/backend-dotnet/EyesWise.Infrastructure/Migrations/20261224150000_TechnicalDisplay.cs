using EyesWise.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace EyesWise.Infrastructure.Migrations;

[DbContext(typeof(EyesWiseDbContext))]
[Migration("20261224150000_TechnicalDisplay")]
public class TechnicalDisplay : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql("""
            CREATE TABLE [Market].[TechnicalDisplay] (
                Id int PRIMARY KEY CHECK (Id = 1),
                HiddenColumns nvarchar(512) NOT NULL
            );
            INSERT INTO [Market].[TechnicalDisplay] VALUES (1, N'');
            """);
    }

    protected override void Down(MigrationBuilder migrationBuilder) =>
        migrationBuilder.DropTable(name: "TechnicalDisplay", schema: "Market");
}
