namespace EyesWise.Domain.Entities;

public class Symbol
{
    public int Id { get; set; }
    public string Isin { get; set; } = null!;          // کد 12 رقمی (IRO1FOLD0001)
    public string? InsCode { get; set; }              // شناسه عددی TSETMC (46348559193224090)
    public string Ticker { get; set; } = null!;        // نماد (فولاد)
    public string CompanyName { get; set; } = null!;   // نام شرکت
    public int SectorId { get; set; }                  // کد صنعت
    public string? SectorName { get; set; }            // نام گروه صنعت
    public long TotalShares { get; set; }              // تعداد کل سهام
    public long BaseVolume { get; set; }               // حجم مبنا
    public double? FreeFloatPercent { get; set; }      // درصد سهام شناور آزاد
    public double? EstimatedEps { get; set; }          // EPS برآوردی
    public double? SectorPe { get; set; }              // P/E گروه
    public bool IsActive { get; set; } = true;
}