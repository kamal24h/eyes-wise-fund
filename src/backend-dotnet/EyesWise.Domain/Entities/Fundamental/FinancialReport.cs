namespace EyesWise.Domain.Entities.Fundamental;

public class FinancialReport
{
    public int Id { get; set; }
    public int SymbolId { get; set; }
    public Symbol Symbol { get; set; } = null!;

    public int FiscalYear { get; set; }             // سال مالی شمسی (مثلاً 1404)
    public ReportPeriodType PeriodMonths { get; set; } // دوره گزارش (3، 6، 9 یا 12 ماهه)
    public bool IsAudited { get; set; }             // حسابرسی شده یا حسابرسی نشده
    public DateOnly PublishDate { get; set; }         // تاریخ انتشار در کدال
    public string? CodalTracingNo { get; set; }      // شماره پیگیری کدال

    // اقلام کلیدی صورت سود و زیان (اعداد به میلیون ریال)
    public decimal Revenue { get; set; }            // درآمدهای عملیاتی (فروش)
    public decimal GrossProfit { get; set; }        // سود ناخالص
    public decimal OperatingProfit { get; set; }    // سود عملیاتی
    public decimal NetProfit { get; set; }          // سود خالص
    public decimal Eps { get; set; }                // سود هر سهم (ریال)

    // اقلام کلیدی ترازنامه (اعداد به میلیون ریال)
    public decimal TotalAssets { get; set; }        // جمع دارایی‌ها
    public decimal TotalLiabilities { get; set; }   // جمع بدهی‌ها
    public decimal ShareholdersEquity { get; set; } // جمع حقوق مالکانه

    public decimal? AdminSellingCost { get; set; }
    public decimal? FinancialCost { get; set; }
    public decimal? Tax { get; set; }
    public decimal? RetainedEarnings { get; set; }
}