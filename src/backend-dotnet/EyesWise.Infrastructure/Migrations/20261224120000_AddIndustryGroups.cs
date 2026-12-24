using Microsoft.EntityFrameworkCore.Migrations;

namespace EyesWise.Infrastructure.Migrations;

public partial class AddIndustryGroups : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.CreateTable(
            name: "IndustryGroups", schema: "Market",
            columns: table => new
            {
                SectorId = table.Column<int>(type: "int", nullable: false),
                SectorName = table.Column<string>(type: "nvarchar(150)", maxLength: 150, nullable: false)
            },
            constraints: table => table.PrimaryKey("PK_IndustryGroups", x => x.SectorId));
    }

    protected override void Down(MigrationBuilder migrationBuilder)
        => migrationBuilder.DropTable(name: "IndustryGroups", schema: "Market");
}
