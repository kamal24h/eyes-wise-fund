using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace EyesWise.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class changeinusers : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "IsActive",
                schema: "Core",
                table: "Users",
                type: "bit",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<string>(
                name: "Role",
                schema: "Core",
                table: "Users",
                type: "nvarchar(max)",
                nullable: false,
                defaultValue: "");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "IsActive",
                schema: "Core",
                table: "Users");

            migrationBuilder.DropColumn(
                name: "Role",
                schema: "Core",
                table: "Users");
        }
    }
}
