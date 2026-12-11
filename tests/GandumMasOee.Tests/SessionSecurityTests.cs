using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Options;
using GandumMasOee.Domain.Auth;
using GandumMasOee.Persistence.Context;
using GandumMasOee.Persistence.Services.AuthService;
using GandumMasOee.WebAPI.Controllers;

namespace GandumMasOee.Tests;
public class SessionSecurityTests {
 [Fact] public async Task LoginCreatesRevocableSessionAndLogoutRevokesIt() {
  var options = new DbContextOptionsBuilder<GandumMasOeeDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options;
  await using var db = new GandumMasOeeDbContext(options);
  var salt = RandomNumberGenerator.GetBytes(16);
  var hash = Rfc2898DeriveBytes.Pbkdf2(Encoding.UTF8.GetBytes("test-password"), salt, 100000, HashAlgorithmName.SHA256, 32);
  db.Users.Add(new AppUser { Id=1, Username="test", FullName="Test", Role=AppUserRole.ADMIN, Status=AppUserStatus.ACTIVE, PasswordSalt=Convert.ToBase64String(salt), PasswordHash=Convert.ToBase64String(hash) });
  await db.SaveChangesAsync();
  var auth = new AuthService(db, Options.Create(new JwtSettings { SigningKey = new string('x',64) }));
  var login = await auth.LoginAsync(new LoginRequest { Username="test", Password="test-password" });
  var jwt = new JwtSecurityTokenHandler().ReadJwtToken(login.AccessToken);
  var id = jwt.Claims.Single(x=>x.Type==JwtRegisteredClaimNames.Jti).Value;
  var session = await db.UserSessions.SingleAsync(); Assert.Equal(id,session.SessionId); Assert.Null(session.RevokedAt);
  var controller = new AuthController(auth,new FakeEnvironment(),db) { ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext { User = new ClaimsPrincipal(new ClaimsIdentity([new Claim(JwtRegisteredClaimNames.Jti,id)],"test")) } } };
  Assert.IsType<OkObjectResult>(await controller.Logout()); Assert.NotNull(session.RevokedAt);
 }
 private sealed class FakeEnvironment : IWebHostEnvironment {
  public string ApplicationName {get;set;}="Test"; public IFileProvider WebRootFileProvider {get;set;}=new NullFileProvider(); public string WebRootPath {get;set;}=""; public string EnvironmentName {get;set;}="Development"; public string ContentRootPath {get;set;}=""; public IFileProvider ContentRootFileProvider {get;set;}=new NullFileProvider();
 }
}
