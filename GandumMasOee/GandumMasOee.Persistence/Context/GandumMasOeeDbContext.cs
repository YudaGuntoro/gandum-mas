using GandumMasOee.Domain.Auth;
using Microsoft.EntityFrameworkCore;

namespace GandumMasOee.Persistence.Context;

public class GandumMasOeeDbContext : DbContext
{
    public GandumMasOeeDbContext(DbContextOptions<GandumMasOeeDbContext> options) : base(options)
    {
    }

    public DbSet<AppUser> Users => Set<AppUser>();
    public DbSet<AccessRole> AccessRoles => Set<AccessRole>();
    public DbSet<AccessRolePage> AccessRolePages => Set<AccessRolePage>();
    public DbSet<UserSession> UserSessions => Set<UserSession>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);

        modelBuilder.Entity<AccessRole>(entity => { entity.ToTable("access_roles"); entity.HasKey(x => x.Id); entity.Property(x => x.Name).HasMaxLength(80); entity.Property(x => x.BaseRole).HasConversion<string>().HasMaxLength(30); entity.HasIndex(x => x.Name).IsUnique(); });
        modelBuilder.Entity<AccessRolePage>(entity => { entity.ToTable("access_role_pages"); entity.HasKey(x => new { x.RoleId, x.PageKey }); entity.Property(x => x.PageKey).HasMaxLength(60); entity.HasOne<AccessRole>().WithMany().HasForeignKey(x => x.RoleId).OnDelete(DeleteBehavior.Cascade); });
        modelBuilder.Entity<UserSession>(entity =>
        {
            entity.ToTable("user_sessions");
            entity.HasKey(x => x.SessionId);
            entity.Property(x => x.SessionId).HasColumnName("session_id").HasMaxLength(32);
            entity.Property(x => x.UserId).HasColumnName("user_id");
            entity.Property(x => x.ExpiresAt).HasColumnName("expires_at");
            entity.Property(x => x.RevokedAt).HasColumnName("revoked_at");
            entity.HasOne<AppUser>().WithMany().HasForeignKey(x => x.UserId);
        });

        modelBuilder.Entity<AppUser>(entity =>
        {
            entity.ToTable("users");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.Username).HasColumnName("username").HasMaxLength(80).IsRequired();
            entity.Property(x => x.FullName).HasColumnName("full_name").HasMaxLength(150).IsRequired();
            entity.Property(x => x.Email).HasColumnName("email").HasMaxLength(150);
            entity.Property(x => x.Phone).HasColumnName("phone").HasMaxLength(50);
            entity.Property(x => x.AccessRoleId).HasColumnName("access_role_id");
            entity.HasOne<AccessRole>().WithMany().HasForeignKey(x => x.AccessRoleId);
            entity.Property(x => x.Role).HasColumnName("role").HasConversion<string>().HasMaxLength(30);
            entity.Property(x => x.Status).HasColumnName("status").HasConversion<string>().HasMaxLength(30);
            entity.Property(x => x.PasswordHash).HasColumnName("password_hash").HasMaxLength(255).IsRequired();
            entity.Property(x => x.PasswordSalt).HasColumnName("password_salt").HasMaxLength(255).IsRequired();
            entity.Property(x => x.LastLoginAt).HasColumnName("last_login_at");
            entity.Property(x => x.CreatedAt).HasColumnName("created_at");
            entity.Property(x => x.UpdatedAt).HasColumnName("updated_at");
            entity.HasIndex(x => x.Username).IsUnique();
            entity.HasIndex(x => x.Email).IsUnique();
        });

    }
}
