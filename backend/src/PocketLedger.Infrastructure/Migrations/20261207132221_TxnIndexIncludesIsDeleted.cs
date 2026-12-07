using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace PocketLedger.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class TxnIndexIncludesIsDeleted : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_Txn_User_Date",
                table: "Transaction");

            migrationBuilder.CreateIndex(
                name: "IX_Txn_User_Date",
                table: "Transaction",
                columns: new[] { "UserId", "TxnDate" },
                descending: new[] { false, true })
                .Annotation("SqlServer:Include", new[] { "Type", "Amount", "AccountId", "ToAccountId", "CategoryId", "IsDeleted" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_Txn_User_Date",
                table: "Transaction");

            migrationBuilder.CreateIndex(
                name: "IX_Txn_User_Date",
                table: "Transaction",
                columns: new[] { "UserId", "TxnDate" },
                descending: new[] { false, true })
                .Annotation("SqlServer:Include", new[] { "Type", "Amount", "AccountId", "ToAccountId", "CategoryId" });
        }
    }
}
