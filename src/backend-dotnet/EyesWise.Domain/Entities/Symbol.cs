namespace EyesWise.Domain.Entities;

public class Symbol
{
    public int Id { get; set; }
    public required string Isin { get; set; }         // کد ۱۲ رقمی (مثلاً IRO1FOLD0001)
    public required string Ticker { get; set; }       // نماد (مثلاً فولاد)
    public required string CompanyName { get; set; }  // نام کامل شرکت
    public int SectorId { get; set; }                 // کد گروه صنعت
    public long TotalShares { get; set; }             // تعداد کل سهام
    public bool IsActive { get; set; } = true;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
}