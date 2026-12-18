using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace EyesWise.Infrastructure.Migrations;

public partial class AddFinancialReportExtendedMetrics : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<decimal>(
            name: "AdminSellingCost", schema: "Fundamental", table: "FinancialReports", type: "decimal(20,0)", nullable: true);
        migrationBuilder.AddColumn<decimal>(
            name: "FinancialCost", schema: "Fundamental", table: "FinancialReports", type: "decimal(20,0)", nullable: true);
        migrationBuilder.AddColumn<decimal>(
            name: "Tax", schema: "Fundamental", table: "FinancialReports", type: "decimal(20,0)", nullable: true);
        migrationBuilder.AddColumn<decimal>(
            name: "RetainedEarnings", schema: "Fundamental", table: "FinancialReports", type: "decimal(20,0)", nullable: true);
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropColumn(
            name: "AdminSellingCost", schema: "Fundamental", table: "FinancialReports");
        migrationBuilder.DropColumn(
            name: "FinancialCost", schema: "Fundamental", table: "FinancialReports");
        migrationBuilder.DropColumn(
            name: "Tax", schema: "Fundamental", table: "FinancialReports");
        migrationBuilder.DropColumn(
            name: "RetainedEarnings", schema: "Fundamental", table: "FinancialReports");
    }
}
