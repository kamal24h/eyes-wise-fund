using EyesWise.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using System.Reflection.Emit;

namespace EyesWise.Infrastructure.Persistence;

public class EyesWiseDbContext : DbContext
{
    public EyesWiseDbContext(DbContextOptions<EyesWiseDbContext> options) : base(options) { }

    public DbSet<Symbol> Symbols => Set<Symbol>();
    public DbSet<DailyCandle> DailyCandles => Set<DailyCandle>();
    public DbSet<IntradayTick> IntradayTicks => Set<IntradayTick>();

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

    }
}