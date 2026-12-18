using System.Security.Cryptography;
using System.Text;
using GandumMasOee.Persistence.Services.Shared;

namespace GandumMasOee.Tests;
public class PasswordHashTests
{
    [Fact] public void NewAndLegacyPasswordsBothVerifyWithoutChangingExistingHashes()
    {
        var salt = AuthPasswordHasher.CreateSalt();
        var current = AuthPasswordHasher.HashPassword("test-password", salt);
        Assert.StartsWith("pbkdf2-sha256$600000$", current);
        Assert.True(AuthPasswordHasher.VerifyPassword("test-password", salt, current));
        Assert.False(AuthPasswordHasher.VerifyPassword("wrong-password", salt, current));
        var legacy = Convert.ToBase64String(Rfc2898DeriveBytes.Pbkdf2(Encoding.UTF8.GetBytes("test-password"), Convert.FromBase64String(salt), 100000, HashAlgorithmName.SHA256, 32));
        Assert.True(AuthPasswordHasher.VerifyPassword("test-password", salt, legacy));
        Assert.False(AuthPasswordHasher.VerifyPassword("wrong-password", salt, legacy));
    }
    [Theory] [InlineData("invalid", "invalid")] [InlineData("", "")] [InlineData("AAAAAAAAAAAAAAAAAAAAAA==", "pbkdf2-sha256$999999999$invalid")]
    public void CorruptOrUnrecognizedHashesFailClosed(string salt, string hash) =>
        Assert.False(AuthPasswordHasher.VerifyPassword("test-password", salt, hash));
}
