
namespace EyesWise.Domain.Entities;

public class IntradayTick
{
    public long Id { get; set; }
    public int SymbolId { get; set; }
    public double Price { get; set; }
    public long Volume { get; set; }
    public long BuyVolume { get; set; }
    public long SellVolume { get; set; }
    public DateTime TradeTimeUtc { get; set; }
}