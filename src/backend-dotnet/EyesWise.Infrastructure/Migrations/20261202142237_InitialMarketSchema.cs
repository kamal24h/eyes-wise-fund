using EyesWise.Domain.Entities;
using Microsoft.EntityFrameworkCore.Metadata.Internal;
using Microsoft.EntityFrameworkCore.Migrations;
using System;

#nullable disable

namespace EyesWise.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class InitialMarketSchema : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.EnsureSchema(
                name: "History");

            migrationBuilder.EnsureSchema(
                name: "Market");

            migrationBuilder.CreateTable(
                name: "DailyCandles",
                schema: "History",
                columns: table => new
                {
                    SymbolId = table.Column<int>(type: "int", nullable: false),
                    TradeDate = table.Column<DateOnly>(type: "date", nullable: false),
                    Open = table.Column<double>(type: "float", nullable: false),
                    High = table.Column<double>(type: "float", nullable: false),
                    Low = table.Column<double>(type: "float", nullable: false),
                    Close = table.Column<double>(type: "float", nullable: false),
                    FinalPrice = table.Column<double>(type: "float", nullable: false),
                    Volume = table.Column<long>(type: "bigint", nullable: false),
                    Value = table.Column<decimal>(type: "decimal(20,0)", nullable: false),
                    TradeCount = table.Column<int>(type: "int", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_DailyCandles", x => new { x.SymbolId, x.TradeDate });
                });

            migrationBuilder.CreateTable(
                name: "Symbols",
                schema: "Market",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    Isin = table.Column<string>(type: "varchar(16)", unicode: false, maxLength: 16, nullable: false),
                    Ticker = table.Column<string>(type: "nvarchar(50)", maxLength: 50, nullable: false),
                    CompanyName = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    SectorId = table.Column<int>(type: "int", nullable: false),
                    TotalShares = table.Column<long>(type: "bigint", nullable: false),
                    IsActive = table.Column<bool>(type: "bit", nullable: false),
                    UpdatedAt = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Symbols", x => x.Id);
                });

            migrationBuilder.CreateIndex(
                name: "IX_Symbols_Isin",
                schema: "Market",
                table: "Symbols",
                column: "Isin",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_Symbols_Ticker",
                schema: "Market",
                table: "Symbols",
                column: "Ticker");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "DailyCandles",
                schema: "History");

            migrationBuilder.DropTable(
                name: "Symbols",
                schema: "Market");
        }
    }

    
}
