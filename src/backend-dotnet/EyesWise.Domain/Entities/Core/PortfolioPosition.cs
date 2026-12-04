namespace EyesWise.Domain.Entities.Core;

public class PortfolioPosition
{
    public int Id { get; set; }
    public int UserId { get; set; }
    public User User { get; set; } = null!;

    public int SymbolId { get; set; }
    public Symbol Symbol { get; set; } = null!;

    public long Quantity { get; set; }           // تعداد سهام
    public double AverageBuyPrice { get; set; }  // میانگین قیمت خرید (ریال)
    public DateTime UpdatedAtUtc { get; set; } = DateTime.UtcNow;
}