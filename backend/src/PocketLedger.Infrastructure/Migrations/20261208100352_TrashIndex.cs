using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace PocketLedger.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class TrashIndex : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateIndex(
                name: "IX_Txn_Trash",
                table: "Transaction",
                columns: new[] { "UserId", "DeletedAtUtc" },
                filter: "[IsDeleted] = 1");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_Txn_Trash",
                table: "Transaction");
        }
    }
}
