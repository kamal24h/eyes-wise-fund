using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using EyesWise.Domain.Entities.Core;
using EyesWise.Infrastructure.Persistence;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;

namespace EyesWise.Api.Controllers;

public record RegisterDto(string FullName, string Email, string Password);
public record LoginDto(string Email, string Password);

[ApiController]
[Route("api/[controller]")]
public class AuthController : ControllerBase
{
    private readonly EyesWiseDbContext _db;
    private readonly IConfiguration _config;

    public AuthController(EyesWiseDbContext db, IConfiguration config)
    {
        _db = db;
        _config = config;
    }

    [HttpPost("register")]
    public async Task<IActionResult> Register(RegisterDto dto, CancellationToken ct)
    {
        var email = dto.Email.Trim().ToLowerInvariant();
        if (await _db.Users.AnyAsync(u => u.Email == email, ct))
            return BadRequest(new { Message = "این ایمیل قبلاً ثبت شده است." });

        var user = new User
        {
            FullName = dto.FullName.Trim(),
            Email = email,
            PasswordHash = BCrypt.Net.BCrypt.HashPassword(dto.Password),
            Tier = SubscriptionTier.Pro
        };

        _db.Users.Add(user);
        await _db.SaveChangesAsync(ct);

        return Ok(new { Token = GenerateToken(user), User = new { user.Id, user.FullName, user.Email, Tier = user.Tier.ToString() } });
    }

    [HttpPost("login")]
    public async Task<IActionResult> Login(LoginDto dto, CancellationToken ct)
    {
        var email = dto.Email.Trim().ToLowerInvariant();
        var user = await _db.Users.FirstOrDefaultAsync(u => u.Email == email, ct);

        if (user is null || !BCrypt.Net.BCrypt.Verify(dto.Password, user.PasswordHash))
            return Unauthorized(new { Message = "ایمیل یا رمز عبور اشتباه است." });

        return Ok(new { Token = GenerateToken(user), User = new { user.Id, user.FullName, user.Email, Tier = user.Tier.ToString() } });
    }

    [Authorize]
    [HttpGet("dashboard")]
    public async Task<IActionResult> GetUserDashboard(CancellationToken ct)
    {
        var userId = int.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!);

        var watchlist = await _db.UserWatchlists
            .AsNoTracking()
            .Where(w => w.UserId == userId)
            .Select(w => new { w.Symbol.Id, w.Symbol.Isin, w.Symbol.Ticker, w.Symbol.CompanyName })
            .ToListAsync(ct);

        var portfolio = await _db.PortfolioPositions
            .AsNoTracking()
            .Where(p => p.UserId == userId)
            .Select(p => new { p.Symbol.Isin, p.Symbol.Ticker, p.Quantity, p.AverageBuyPrice })
            .ToListAsync(ct);

        return Ok(new { Watchlist = watchlist, Portfolio = portfolio });
    }

    private string GenerateToken(User user)
    {
        var claims = new[]
        {
            new Claim(ClaimTypes.NameIdentifier, user.Id.ToString()),
            new Claim(ClaimTypes.Email, user.Email),
            new Claim(ClaimTypes.Name, user.FullName),
            new Claim("tier", user.Tier.ToString())
        };

        var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(_config["Jwt:Key"]!));
        var creds = new SigningCredentials(key, SecurityAlgorithms.HmacSha256);

        var token = new JwtSecurityToken(
            issuer: _config["Jwt:Issuer"],
            audience: _config["Jwt:Audience"],
            claims: claims,
            expires: DateTime.UtcNow.AddMinutes(double.Parse(_config["Jwt:ExpireMinutes"]!)),
            signingCredentials: creds
        );

        return new JwtSecurityTokenHandler().WriteToken(token);
    }
}