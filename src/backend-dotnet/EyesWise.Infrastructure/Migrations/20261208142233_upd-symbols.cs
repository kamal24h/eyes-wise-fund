using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace EyesWise.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class updsymbols : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_Symbols_Ticker",
                schema: "Market",
                table: "Symbols");

            migrationBuilder.DropColumn(
                name: "UpdatedAt",
                schema: "Market",
                table: "Symbols");

            migrationBuilder.AlterColumn<string>(
                name: "Isin",
                schema: "Market",
                table: "Symbols",
                type: "varchar(20)",
                unicode: false,
                maxLength: 20,
                nullable: false,
                oldClrType: typeof(string),
                oldType: "varchar(16)",
                oldUnicode: false,
                oldMaxLength: 16);

            migrationBuilder.AddColumn<long>(
                name: "BaseVolume",
                schema: "Market",
                table: "Symbols",
                type: "bigint",
                nullable: false,
                defaultValue: 0L);

            migrationBuilder.AddColumn<double>(
                name: "EstimatedEps",
                schema: "Market",
                table: "Symbols",
                type: "float",
                nullable: true);

            migrationBuilder.AddColumn<double>(
                name: "FreeFloatPercent",
                schema: "Market",
                table: "Symbols",
                type: "float",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "InsCode",
                schema: "Market",
                table: "Symbols",
                type: "varchar(32)",
                unicode: false,
                maxLength: 32,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "SectorName",
                schema: "Market",
                table: "Symbols",
                type: "nvarchar(150)",
                maxLength: 150,
                nullable: true);

            migrationBuilder.AddColumn<double>(
                name: "SectorPe",
                schema: "Market",
                table: "Symbols",
                type: "float",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_Symbols_InsCode",
                schema: "Market",
                table: "Symbols",
                column: "InsCode");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_Symbols_InsCode",
                schema: "Market",
                table: "Symbols");

            migrationBuilder.DropColumn(
                name: "BaseVolume",
                schema: "Market",
                table: "Symbols");

            migrationBuilder.DropColumn(
                name: "EstimatedEps",
                schema: "Market",
                table: "Symbols");

            migrationBuilder.DropColumn(
                name: "FreeFloatPercent",
                schema: "Market",
                table: "Symbols");

            migrationBuilder.DropColumn(
                name: "InsCode",
                schema: "Market",
                table: "Symbols");

            migrationBuilder.DropColumn(
                name: "SectorName",
                schema: "Market",
                table: "Symbols");

            migrationBuilder.DropColumn(
                name: "SectorPe",
                schema: "Market",
                table: "Symbols");

            migrationBuilder.AlterColumn<string>(
                name: "Isin",
                schema: "Market",
                table: "Symbols",
                type: "varchar(16)",
                unicode: false,
                maxLength: 16,
                nullable: false,
                oldClrType: typeof(string),
                oldType: "varchar(20)",
                oldUnicode: false,
                oldMaxLength: 20);

            migrationBuilder.AddColumn<DateTime>(
                name: "UpdatedAt",
                schema: "Market",
                table: "Symbols",
                type: "datetime2",
                nullable: false,
                defaultValue: new DateTime(1, 1, 1, 0, 0, 0, 0, DateTimeKind.Unspecified));

            migrationBuilder.CreateIndex(
                name: "IX_Symbols_Ticker",
                schema: "Market",
                table: "Symbols",
                column: "Ticker");
        }
    }
}
