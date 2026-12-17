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
public record WatchlistToggleDto(string Isin);
public record UpsertPortfolioDto(string Isin, long Quantity, double AverageBuyPrice);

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
            Role = "User",
            IsActive = true,
            Tier = SubscriptionTier.Pro
        };

        _db.Users.Add(user);
        await _db.SaveChangesAsync(ct);

        return Ok(new
        {
            Token = GenerateToken(user),
            User = new
            {
                user.Id,
                user.FullName,
                user.Email,
                user.Role,
                user.IsActive,
                Tier = user.Tier.ToString()
            }
        });
    }

    [HttpPost("login")]
    public async Task<IActionResult> Login(LoginDto dto, CancellationToken ct)
    {
        var email = dto.Email.Trim().ToLowerInvariant();
        var user = await _db.Users.FirstOrDefaultAsync(u => u.Email == email, ct);

        if (user is null || !BCrypt.Net.BCrypt.Verify(dto.Password, user.PasswordHash))
            return Unauthorized(new { Message = "ایمیل یا رمز عبور اشتباه است." });

        if (!user.IsActive)
            return StatusCode(StatusCodes.Status403Forbidden, new { Message = "حساب کاربری شما غیرفعال شده است. با مدیر سیستم تماس بگیرید." });

        return Ok(new
        {
            Token = GenerateToken(user),
            User = new
            {
                user.Id,
                user.FullName,
                user.Email,
                user.Role,
                user.IsActive,
                Tier = user.Tier.ToString()
            }
        });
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

    // 1. افزودن نماد به دیده‌بان شخصی کاربر
    [Authorize]
    [HttpPost("watchlist")]
    public async Task<IActionResult> AddToWatchlist([FromBody] WatchlistToggleDto dto, CancellationToken ct)
    {
        var userId = int.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!);
        var normalizedIsin = dto.Isin.Trim().ToUpperInvariant();

        var symbol = await _db.Symbols
            .AsNoTracking()
            .FirstOrDefaultAsync(s => s.Isin == normalizedIsin, ct);

        if (symbol is null)
            return NotFound(new { Message = "نماد مورد نظر یافت نشد." });

        var exists = await _db.UserWatchlists
            .AnyAsync(w => w.UserId == userId && w.SymbolId == symbol.Id, ct);

        if (exists)
            return Ok(new { Message = "این نماد قبلاً در دیده‌بان شما ثبت شده است." });

        _db.UserWatchlists.Add(new UserWatchlist
        {
            UserId = userId,
            SymbolId = symbol.Id,
            AddedAtUtc = DateTime.UtcNow
        });

        await _db.SaveChangesAsync(ct);
        return Ok(new { Message = $"نماد {symbol.Ticker} به دیده‌بان اضافه شد.", symbol.Isin, symbol.Ticker });
    }

    // 2. حذف نماد از دیده‌بان شخصی کاربر
    [Authorize]
    [HttpDelete("watchlist/{isin}")]
    public async Task<IActionResult> RemoveFromWatchlist(string isin, CancellationToken ct)
    {
        var userId = int.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!);
        var normalizedIsin = isin.Trim().ToUpperInvariant();

        var item = await _db.UserWatchlists
            .Include(w => w.Symbol)
            .FirstOrDefaultAsync(w => w.UserId == userId && w.Symbol.Isin == normalizedIsin, ct);

        if (item is null)
            return NotFound(new { Message = "نماد در دیده‌بان شما یافت نشد." });

        _db.UserWatchlists.Remove(item);
        await _db.SaveChangesAsync(ct);

        return Ok(new { Message = $"نماد {item.Symbol.Ticker} از دیده‌بان حذف شد." });
    }

    // 3. ثبت یا به‌روزرسانی دارایی در پرتفوی کاربر (Upsert)
    [Authorize]
    [HttpPost("portfolio")]
    public async Task<IActionResult> UpsertPortfolioPosition([FromBody] UpsertPortfolioDto dto, CancellationToken ct)
    {
        if (dto.Quantity <= 0 || dto.AverageBuyPrice <= 0)
            return BadRequest(new { Message = "تعداد سهام و قیمت خرید باید بزرگ‌تر از صفر باشند." });

        var userId = int.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!);
        var normalizedIsin = dto.Isin.Trim().ToUpperInvariant();

        var symbol = await _db.Symbols
            .AsNoTracking()
            .FirstOrDefaultAsync(s => s.Isin == normalizedIsin, ct);

        if (symbol is null)
            return NotFound(new { Message = "نماد مورد نظر یافت نشد." });

        var existingPosition = await _db.PortfolioPositions
            .FirstOrDefaultAsync(p => p.UserId == userId && p.SymbolId == symbol.Id, ct);

        if (existingPosition is null)
        {
            existingPosition = new PortfolioPosition
            {
                UserId = userId,
                SymbolId = symbol.Id,
                Quantity = dto.Quantity,
                AverageBuyPrice = dto.AverageBuyPrice,
                UpdatedAtUtc = DateTime.UtcNow
            };
            _db.PortfolioPositions.Add(existingPosition);
        }
        else
        {
            // به‌روزرسانی تعداد و میانگین قیمت تمام‌شده
            existingPosition.Quantity = dto.Quantity;
            existingPosition.AverageBuyPrice = dto.AverageBuyPrice;
            existingPosition.UpdatedAtUtc = DateTime.UtcNow;
        }

        await _db.SaveChangesAsync(ct);

        return Ok(new
        {
            Message = $"موقعیت معاملاتی {symbol.Ticker} در پرتفوی ثبت شد.",
            Position = new
            {
                symbol.Isin,
                symbol.Ticker,
                existingPosition.Quantity,
                existingPosition.AverageBuyPrice
            }
        });
    }

    // 4. حذف کامل یک نماد از پرتفوی کاربر
    [Authorize]
    [HttpDelete("portfolio/{isin}")]
    public async Task<IActionResult> RemoveFromPortfolio(string isin, CancellationToken ct)
    {
        var userId = int.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!);
        var normalizedIsin = isin.Trim().ToUpperInvariant();

        var position = await _db.PortfolioPositions
            .Include(p => p.Symbol)
            .FirstOrDefaultAsync(p => p.UserId == userId && p.Symbol.Isin == normalizedIsin, ct);

        if (position is null)
            return NotFound(new { Message = "این نماد در پرتفوی شما وجود ندارد." });

        _db.PortfolioPositions.Remove(position);
        await _db.SaveChangesAsync(ct);

        return Ok(new { Message = $"نماد {position.Symbol.Ticker} از پرتفوی حذف شد." });
    }

    // سایر متدهای dashboard, watchlist, portfolio بدون تغییر باقی می‌مانند...

    private string GenerateToken(User user)
    {
        var claims = new[]
        {
            new Claim(ClaimTypes.NameIdentifier, user.Id.ToString()),
            new Claim(ClaimTypes.Email, user.Email),
            new Claim(ClaimTypes.Name, user.FullName),
            new Claim(ClaimTypes.Role, user.Role),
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