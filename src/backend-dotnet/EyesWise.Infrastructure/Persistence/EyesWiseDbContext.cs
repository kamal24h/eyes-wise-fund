using EyesWise.Domain.Entities;
using EyesWise.Domain.Entities.Fundamental;
using Microsoft.EntityFrameworkCore;
using System.Reflection.Emit;

namespace EyesWise.Infrastructure.Persistence;

public class EyesWiseDbContext : DbContext
{
    public EyesWiseDbContext(DbContextOptions<EyesWiseDbContext> options) : base(options) { }

    public DbSet<Symbol> Symbols => Set<Symbol>();
    public DbSet<DailyCandle> DailyCandles => Set<DailyCandle>();
    public DbSet<IntradayTick> IntradayTicks => Set<IntradayTick>();
    public DbSet<FinancialReport> FinancialReports => Set<FinancialReport>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        // جدول اطلاعات پایه در Schema: Market
        modelBuilder.Entity<Symbol>(entity =>
        {
            entity.ToTable("Symbols", schema: "Market");
            entity.HasKey(x => x.Id);
            entity.HasIndex(x => x.Isin).IsUnique();
            entity.HasIndex(x => x.Ticker);
            entity.Property(x => x.Isin).HasMaxLength(16).IsUnicode(false);
            entity.Property(x => x.Ticker).HasMaxLength(50);
            entity.Property(x => x.CompanyName).HasMaxLength(200);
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

            entity.HasOne(x => x.Symbol)
                .WithMany()
                .HasForeignKey(x => x.SymbolId)
                .OnDelete(DeleteBehavior.Cascade);
        });
        
    }
}