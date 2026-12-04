namespace EyesWise.Domain.Entities.Core;

public class UserWatchlist
{
    public int Id { get; set; }
    public int UserId { get; set; }
    public User User { get; set; } = null!;

    public int SymbolId { get; set; }
    public Symbol Symbol { get; set; } = null!;
    public DateTime AddedAtUtc { get; set; } = DateTime.UtcNow;
}
