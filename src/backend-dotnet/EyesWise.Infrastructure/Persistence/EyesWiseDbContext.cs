using EyesWise.Domain.Entities;
using EyesWise.Domain.Entities.Fundamental;
using EyesWise.Domain.Entities.Core;
using Microsoft.EntityFrameworkCore;
using System.Reflection.Emit;

namespace EyesWise.Infrastructure.Persistence;

public class EyesWiseDbContext : DbContext
{
    public EyesWiseDbContext(DbContextOptions<EyesWiseDbContext> options) : base(options) { }

    public DbSet<IndustryGroup> IndustryGroups => Set<IndustryGroup>();
    public DbSet<Symbol> Symbols => Set<Symbol>();
    public DbSet<DailyCandle> DailyCandles => Set<DailyCandle>();
    public DbSet<IntradayTick> IntradayTicks => Set<IntradayTick>();
    public DbSet<FinancialReport> FinancialReports => Set<FinancialReport>();
    public DbSet<User> Users => Set<User>();
    public DbSet<UserWatchlist> UserWatchlists => Set<UserWatchlist>();
    public DbSet<PortfolioPosition> PortfolioPositions => Set<PortfolioPosition>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        // جدول اطلاعات پایه در Schema: Market
        modelBuilder.Entity<IndustryGroup>(entity =>
        {
            entity.ToTable("IndustryGroups", "Market");
            entity.HasKey(x => x.SectorId);
            entity.Property(x => x.SectorId).ValueGeneratedNever();
            entity.Property(x => x.SectorName).IsRequired().HasMaxLength(150);
        });

        modelBuilder.Entity<Symbol>(entity =>
{
    entity.ToTable("Symbols", schema: "Market");
    entity.HasKey(x => x.Id);
    entity.HasIndex(x => x.Isin).IsUnique();
    entity.HasIndex(x => x.InsCode);

    entity.Property(x => x.Isin).HasMaxLength(20).IsUnicode(false).IsRequired();
    entity.Property(x => x.InsCode).HasMaxLength(32).IsUnicode(false);
    entity.Property(x => x.Ticker).HasMaxLength(50).IsRequired();
    entity.Property(x => x.CompanyName).HasMaxLength(200).IsRequired();
    entity.Property(x => x.SectorName).HasMaxLength(150);
});

        // جدول تاریخچه معاملات در Schema: History
        modelBuilder.Entity<DailyCandle>(entity =>
        {
            entity.ToTable("DailyCandles", schema: "History");
            // کلید ترکیبی (نماد + تاریخ) برای جستجوی سریع سری زمانی
            entity.HasKey(x => new { x.SymbolId, x.TradeDate });
            entity.Property(x => x.Value).HasColumnType("decimal(20,0)");
        });

        modelBuilder.Entity<IntradayTick>(entity =>
        {
            entity.ToTable("IntradayTicks", schema: "History");
            entity.HasKey(x => x.Id);
            entity.HasIndex(x => new { x.SymbolId, x.TradeTimeUtc });
        });

        // جدول گزارشات مالی در Schema: Fundamental
        modelBuilder.Entity<FinancialReport>(entity =>
        {
            entity.ToTable("FinancialReports", schema: "Fundamental");
            entity.HasKey(x => x.Id);

            // جلوگیری از ثبت گزارش تکراری برای یک دوره و وضعیت حسابرسی مشخص
            entity.HasIndex(x => new { x.SymbolId, x.FiscalYear, x.PeriodMonths, x.IsAudited })
                .IsUnique();

            entity.Property(x => x.CodalTracingNo).HasMaxLength(32).IsUnicode(false);
            entity.Property(x => x.Revenue).HasColumnType("decimal(20,0)");
            entity.Property(x => x.GrossProfit).HasColumnType("decimal(20,0)");
            entity.Property(x => x.OperatingProfit).HasColumnType("decimal(20,0)");
            entity.Property(x => x.NetProfit).HasColumnType("decimal(20,0)");
            entity.Property(x => x.Eps).HasColumnType("decimal(12,2)");
            entity.Property(x => x.TotalAssets).HasColumnType("decimal(20,0)");
            entity.Property(x => x.TotalLiabilities).HasColumnType("decimal(20,0)");
            entity.Property(x => x.ShareholdersEquity).HasColumnType("decimal(20,0)");
            entity.Property(x => x.AdminSellingCost).HasColumnType("decimal(20,0)");
            entity.Property(x => x.FinancialCost).HasColumnType("decimal(20,0)");
            entity.Property(x => x.Tax).HasColumnType("decimal(20,0)");
            entity.Property(x => x.RetainedEarnings).HasColumnType("decimal(20,0)");

            entity.HasOne(x => x.Symbol)
                .WithMany()
                .HasForeignKey(x => x.SymbolId)
                .OnDelete(DeleteBehavior.Cascade);
        });
        
        // جدول کاربران در Schema: Core
        modelBuilder.Entity<User>(entity =>
        {
            entity.ToTable("Users", schema: "Core");
            entity.HasKey(x => x.Id);
            entity.HasIndex(x => x.Email).IsUnique();
            entity.Property(x => x.FullName).HasMaxLength(150).IsRequired();
            entity.Property(x => x.Email).HasMaxLength(200).IsUnicode(false).IsRequired();
            entity.Property(x => x.PasswordHash).HasMaxLength(256).IsRequired();
        });

        // جدول واچ لیست کاربران در Schema: Core
        modelBuilder.Entity<UserWatchlist>(entity =>
        {
            entity.ToTable("UserWatchlists", schema: "Core");
            entity.HasKey(x => x.Id);
            entity.HasIndex(x => new { x.UserId, x.SymbolId }).IsUnique();
        });

        // جدول پوزیشن های پرتفوی کاربران در Schema: Core
        modelBuilder.Entity<PortfolioPosition>(entity =>
        {
            entity.ToTable("PortfolioPositions", schema: "Core");
            entity.HasKey(x => x.Id);
            entity.HasIndex(x => new { x.UserId, x.SymbolId }).IsUnique();
        });

    }
}