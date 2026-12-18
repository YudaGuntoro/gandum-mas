using System.Security.Cryptography;
using System.Text;

namespace GandumMasOee.Persistence.Services.Shared;

public static class AuthPasswordHasher
{
    private const int SaltSize = 16;
    private const int HashSize = 32;
    private const int Iterations = 600000;
    private const int LegacyIterations = 100000;
    private const string Prefix = "pbkdf2-sha256$600000$";
    public static string CreateSalt() => Convert.ToBase64String(RandomNumberGenerator.GetBytes(SaltSize));
    private static byte[] Derive(string password, byte[] salt, int iterations) =>
        Rfc2898DeriveBytes.Pbkdf2(Encoding.UTF8.GetBytes(password), salt, iterations, HashAlgorithmName.SHA256, HashSize);
    public static string HashPassword(string password, string salt)
    {
        var bytes = Convert.FromBase64String(salt);
        if (bytes.Length != SaltSize) throw new ArgumentException("Invalid password salt.");
        return Prefix + Convert.ToBase64String(Derive(password, bytes, Iterations));
    }
    public static bool VerifyPassword(string password, string salt, string expectedHash)
    {
        var modern = expectedHash.StartsWith(Prefix, StringComparison.Ordinal);
        byte[] saltBytes, expected;
        try {
            saltBytes = Convert.FromBase64String(salt);
            expected = Convert.FromBase64String(modern ? expectedHash[Prefix.Length..] : expectedHash);
            if (saltBytes.Length != SaltSize || expected.Length != HashSize) throw new FormatException();
        }
        catch (FormatException) {
            // A damaged stored verifier must fail authentication without exposing an exception.
            _ = Derive(password, new byte[SaltSize], Iterations); return false;
        }
        var hash = Derive(password, saltBytes, modern ? Iterations : LegacyIterations);
        // Keep legacy and absent-account checks at the same total work factor.
        if (!modern) _ = Derive(password, saltBytes, Iterations - LegacyIterations);
        return CryptographicOperations.FixedTimeEquals(hash, expected);
    }
}
