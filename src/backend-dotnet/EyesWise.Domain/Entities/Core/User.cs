namespace EyesWise.Domain.Entities.Core;

public class User
{
    public int Id { get; set; }
    public string FullName { get; set; } = null!;
    public string Email { get; set; } = null!;
    public string PasswordHash { get; set; } = null!;
    public string Role { get; set; } = "User"; // Admin, Analyst, User
    public bool IsActive { get; set; } = true;
    public SubscriptionTier Tier { get; set; } = SubscriptionTier.Free;
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;

    public ICollection<UserWatchlist> Watchlists { get; set; } = [];
    public ICollection<PortfolioPosition> Portfolio { get; set; } = [];
}
