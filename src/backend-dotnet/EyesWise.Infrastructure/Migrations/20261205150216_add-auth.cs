using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace EyesWise.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class addauth : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.EnsureSchema(
                name: "Fundamental");

            migrationBuilder.EnsureSchema(
                name: "Core");

            migrationBuilder.CreateTable(
                name: "FinancialReports",
                schema: "Fundamental",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    SymbolId = table.Column<int>(type: "int", nullable: false),
                    FiscalYear = table.Column<int>(type: "int", nullable: false),
                    PeriodMonths = table.Column<int>(type: "int", nullable: false),
                    IsAudited = table.Column<bool>(type: "bit", nullable: false),
                    PublishDate = table.Column<DateOnly>(type: "date", nullable: false),
                    CodalTracingNo = table.Column<string>(type: "varchar(32)", unicode: false, maxLength: 32, nullable: true),
                    Revenue = table.Column<decimal>(type: "decimal(20,0)", nullable: false),
                    GrossProfit = table.Column<decimal>(type: "decimal(20,0)", nullable: false),
                    OperatingProfit = table.Column<decimal>(type: "decimal(20,0)", nullable: false),
                    NetProfit = table.Column<decimal>(type: "decimal(20,0)", nullable: false),
                    Eps = table.Column<decimal>(type: "decimal(12,2)", nullable: false),
                    TotalAssets = table.Column<decimal>(type: "decimal(20,0)", nullable: false),
                    TotalLiabilities = table.Column<decimal>(type: "decimal(20,0)", nullable: false),
                    ShareholdersEquity = table.Column<decimal>(type: "decimal(20,0)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_FinancialReports", x => x.Id);
                    table.ForeignKey(
                        name: "FK_FinancialReports_Symbols_SymbolId",
                        column: x => x.SymbolId,
                        principalSchema: "Market",
                        principalTable: "Symbols",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "IntradayTicks",
                schema: "History",
                columns: table => new
                {
                    Id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    SymbolId = table.Column<int>(type: "int", nullable: false),
                    Price = table.Column<double>(type: "float", nullable: false),
                    Volume = table.Column<long>(type: "bigint", nullable: false),
                    BuyVolume = table.Column<long>(type: "bigint", nullable: false),
                    SellVolume = table.Column<long>(type: "bigint", nullable: false),
                    TradeTimeUtc = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_IntradayTicks", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "Users",
                schema: "Core",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    FullName = table.Column<string>(type: "nvarchar(150)", maxLength: 150, nullable: false),
                    Email = table.Column<string>(type: "varchar(200)", unicode: false, maxLength: 200, nullable: false),
                    PasswordHash = table.Column<string>(type: "nvarchar(256)", maxLength: 256, nullable: false),
                    Tier = table.Column<int>(type: "int", nullable: false),
                    CreatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Users", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "PortfolioPositions",
                schema: "Core",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    UserId = table.Column<int>(type: "int", nullable: false),
                    SymbolId = table.Column<int>(type: "int", nullable: false),
                    Quantity = table.Column<long>(type: "bigint", nullable: false),
                    AverageBuyPrice = table.Column<double>(type: "float", nullable: false),
                    UpdatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_PortfolioPositions", x => x.Id);
                    table.ForeignKey(
                        name: "FK_PortfolioPositions_Symbols_SymbolId",
                        column: x => x.SymbolId,
                        principalSchema: "Market",
                        principalTable: "Symbols",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_PortfolioPositions_Users_UserId",
                        column: x => x.UserId,
                        principalSchema: "Core",
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "UserWatchlists",
                schema: "Core",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    UserId = table.Column<int>(type: "int", nullable: false),
                    SymbolId = table.Column<int>(type: "int", nullable: false),
                    AddedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_UserWatchlists", x => x.Id);
                    table.ForeignKey(
                        name: "FK_UserWatchlists_Symbols_SymbolId",
                        column: x => x.SymbolId,
                        principalSchema: "Market",
                        principalTable: "Symbols",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_UserWatchlists_Users_UserId",
                        column: x => x.UserId,
                        principalSchema: "Core",
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_FinancialReports_SymbolId_FiscalYear_PeriodMonths_IsAudited",
                schema: "Fundamental",
                table: "FinancialReports",
                columns: new[] { "SymbolId", "FiscalYear", "PeriodMonths", "IsAudited" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_IntradayTicks_SymbolId_TradeTimeUtc",
                schema: "History",
                table: "IntradayTicks",
                columns: new[] { "SymbolId", "TradeTimeUtc" });

            migrationBuilder.CreateIndex(
                name: "IX_PortfolioPositions_SymbolId",
                schema: "Core",
                table: "PortfolioPositions",
                column: "SymbolId");

            migrationBuilder.CreateIndex(
                name: "IX_PortfolioPositions_UserId_SymbolId",
                schema: "Core",
                table: "PortfolioPositions",
                columns: new[] { "UserId", "SymbolId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_Users_Email",
                schema: "Core",
                table: "Users",
                column: "Email",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_UserWatchlists_SymbolId",
                schema: "Core",
                table: "UserWatchlists",
                column: "SymbolId");

            migrationBuilder.CreateIndex(
                name: "IX_UserWatchlists_UserId_SymbolId",
                schema: "Core",
                table: "UserWatchlists",
                columns: new[] { "UserId", "SymbolId" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "FinancialReports",
                schema: "Fundamental");

            migrationBuilder.DropTable(
                name: "IntradayTicks",
                schema: "History");

            migrationBuilder.DropTable(
                name: "PortfolioPositions",
                schema: "Core");

            migrationBuilder.DropTable(
                name: "UserWatchlists",
                schema: "Core");

            migrationBuilder.DropTable(
                name: "Users",
                schema: "Core");
        }
    }
}
