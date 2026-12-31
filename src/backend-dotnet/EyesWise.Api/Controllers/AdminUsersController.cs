using System.Security.Claims;
using EyesWise.Domain.Entities;
using EyesWise.Domain.Entities.Core;
using EyesWise.Infrastructure.Persistence;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace EyesWise.Api.Controllers;

[ApiController]
[Route("api/admin/users")]
[Authorize(Roles = "Admin")]
public class AdminUsersController : ControllerBase
{
    private static readonly string[] AllowedRoles = ["Admin", "Analyst", "User"];
    private readonly EyesWiseDbContext _dbContext;

    public AdminUsersController(EyesWiseDbContext dbContext)
    {
        _dbContext = dbContext;
    }

    public record CreateUserRequest(
        string FullName,
        string Email,
        string Password,
        string Role = "User",
        SubscriptionTier Tier = SubscriptionTier.Institutional
    );

    public record UpdateUserAccessRequest(
        string Role,
        SubscriptionTier? Tier = null,
        bool? IsActive = null
    );

    public record ResetPasswordRequest(string NewPassword);

    [HttpGet]
    public async Task<IActionResult> GetUsers(
        [FromQuery] string? search,
        [FromQuery] string? role,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 20,
        [FromQuery] string? sort = null,
        [FromQuery] string? direction = null,
        CancellationToken ct = default)
    {
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 100);

        var query = _dbContext.Users.AsNoTracking().AsQueryable();

        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim();
            query = query.Where(u =>
                u.FullName.Contains(term) ||
                u.Email.Contains(term));
        }

        if (!string.IsNullOrWhiteSpace(role) && AllowedRoles.Contains(role, StringComparer.OrdinalIgnoreCase))
        {
            var normalizedRole = AllowedRoles.First(r => r.Equals(role, StringComparison.OrdinalIgnoreCase));
            query = query.Where(u => u.Role == normalizedRole);
        }

        if ((sort is not null || direction is not null) &&
            (sort is not ("name" or "email" or "role" or "active" or "id") || direction is not ("asc" or "desc")))
            return BadRequest();

        bool desc = direction == "desc";
        var order = sort switch
        {
            "name" => desc ? query.OrderByDescending(u => u.FullName) : query.OrderBy(u => u.FullName),
            "email" => desc ? query.OrderByDescending(u => u.Email) : query.OrderBy(u => u.Email),
            "role" => desc ? query.OrderByDescending(u => u.Role) : query.OrderBy(u => u.Role),
            "active" => desc ? query.OrderByDescending(u => u.IsActive) : query.OrderBy(u => u.IsActive),
            "id" => desc ? query.OrderByDescending(u => u.Id) : query.OrderBy(u => u.Id),
            _ => query.OrderByDescending(u => u.CreatedAtUtc),
        };
        var totalCount = await query.CountAsync(ct);

        var items = await order.ThenBy(u => u.Id)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .Select(u => new
            {
                u.Id,
                u.FullName,
                u.Email,
                u.Role,
                u.Tier,
                u.IsActive,
                u.CreatedAtUtc
            })
            .ToListAsync(ct);

        return Ok(new
        {
            totalCount,
            page,
            pageSize,
            items,
            availableRoles = AllowedRoles
        });
    }

    [HttpPost]
    public async Task<IActionResult> CreateUser([FromBody] CreateUserRequest request, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(request.FullName) ||
            string.IsNullOrWhiteSpace(request.Email) ||
            string.IsNullOrWhiteSpace(request.Password))
        {
            return BadRequest(new { message = "نام کامل، ایمیل و رمز عبور الزامی هستند." });
        }

        var normalizedEmail = request.Email.Trim().ToLowerInvariant();
        var exists = await _dbContext.Users.AnyAsync(u => u.Email.ToLower() == normalizedEmail, ct);
        if (exists)
        {
            return Conflict(new { message = "کاربری با این ایمیل قبلاً ثبت شده است." });
        }

        var normalizedRole = AllowedRoles.FirstOrDefault(r => r.Equals(request.Role, StringComparison.OrdinalIgnoreCase)) ?? "User";

        var user = new User
        {
            FullName = request.FullName.Trim(),
            Email = normalizedEmail,
            PasswordHash = BCrypt.Net.BCrypt.HashPassword(request.Password),
            Role = normalizedRole,
            Tier = request.Tier,
            IsActive = true,
            CreatedAtUtc = DateTime.UtcNow
        };

        _dbContext.Users.Add(user);
        await _dbContext.SaveChangesAsync(ct);

        return CreatedAtAction(nameof(GetUsers), new { id = user.Id }, new
        {
            user.Id,
            user.FullName,
            user.Email,
            user.Role,
            user.Tier,
            user.IsActive,
            user.CreatedAtUtc
        });
    }

    [HttpPut("{id:int}/access")]
    public async Task<IActionResult> UpdateUserAccess(int id, [FromBody] UpdateUserAccessRequest request, CancellationToken ct)
    {
        var user = await _dbContext.Users.FirstOrDefaultAsync(u => u.Id == id, ct);
        if (user is null)
            return NotFound(new { message = "کاربر مورد نظر یافت نشد." });

        var normalizedRole = AllowedRoles.FirstOrDefault(r => r.Equals(request.Role, StringComparison.OrdinalIgnoreCase));
        if (normalizedRole is null)
            return BadRequest(new { message = "نقش انتخاب‌شده معتبر نیست." });

        // جلوگیری از اینکه ادمین فعلی نقش خودش را تصادفاً از Admin بردارد
        var currentUserIdClaim = User.FindFirstValue(ClaimTypes.NameIdentifier) ?? User.FindFirstValue("sub");
        if (int.TryParse(currentUserIdClaim, out var currentAdminId) &&
            currentAdminId == id &&
            !normalizedRole.Equals("Admin", StringComparison.OrdinalIgnoreCase))
        {
            return BadRequest(new { message = "امکان تغییر نقش Admin برای حساب فعال فعلی وجود ندارد." });
        }

        user.Role = normalizedRole;
        if (request.Tier.HasValue)
            user.Tier = request.Tier.Value;
        if (request.IsActive.HasValue)
            user.IsActive = request.IsActive.Value;

        await _dbContext.SaveChangesAsync(ct);

        return Ok(new
        {
            user.Id,
            user.FullName,
            user.Email,
            user.Role,
            user.Tier,
            user.IsActive
        });
    }

    [HttpPost("{id:int}/reset-password")]
    public async Task<IActionResult> ResetPassword(int id, [FromBody] ResetPasswordRequest request, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(request.NewPassword) || request.NewPassword.Length < 6)
            return BadRequest(new { message = "رمز عبور جدید باید حداقل ۶ کاراکتر باشد." });

        var user = await _dbContext.Users.FirstOrDefaultAsync(u => u.Id == id, ct);
        if (user is null)
            return NotFound(new { message = "کاربر مورد نظر یافت نشد." });

        user.PasswordHash = BCrypt.Net.BCrypt.HashPassword(request.NewPassword);
        await _dbContext.SaveChangesAsync(ct);

        return Ok(new { message = "رمز عبور کاربر با موفقیت بازنشانی شد." });
    }

    [HttpDelete("{id:int}")]
    public async Task<IActionResult> DeleteUser(int id, CancellationToken ct)
    {
        var currentUserIdClaim = User.FindFirstValue(ClaimTypes.NameIdentifier) ?? User.FindFirstValue("sub");
        if (int.TryParse(currentUserIdClaim, out var currentAdminId) && currentAdminId == id)
        {
            return BadRequest(new { message = "نمی‌توانید حساب کاربری ادمین فعلی را حذف کنید." });
        }

        var user = await _dbContext.Users.FirstOrDefaultAsync(u => u.Id == id, ct);
        if (user is null)
            return NotFound(new { message = "کاربر مورد نظر یافت نشد." });

        _dbContext.Users.Remove(user);
        await _dbContext.SaveChangesAsync(ct);

        return NoContent();
    }
}