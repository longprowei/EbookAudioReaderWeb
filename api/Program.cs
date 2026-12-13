using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.RateLimiting;

var app = ReaderApi.Build(WebApplication.CreateBuilder(args));
app.Run();

public static class ReaderApi
{
    public static WebApplication Build(WebApplicationBuilder builder, Action<IServiceCollection>? configure = null)
    {
        // Never emit request bodies, provider errors, credentials or user input.
        builder.Logging.ClearProviders();
        builder.WebHost.ConfigureKestrel(options => options.Limits.MaxRequestBodySize = 12_288);
        builder.Services.AddAuthentication("owner").AddCookie("owner", options => {
            options.Cookie.Name = "folio-owner";
            options.Cookie.HttpOnly = true;
            options.Cookie.SameSite = SameSiteMode.Strict;
            options.Cookie.SecurePolicy = builder.Environment.IsDevelopment() ? CookieSecurePolicy.SameAsRequest : CookieSecurePolicy.Always;
            options.ExpireTimeSpan = TimeSpan.FromHours(12);
            options.SlidingExpiration = false;
            options.Events.OnRedirectToLogin = context => { context.Response.StatusCode = 401; return Task.CompletedTask; };
        });
        builder.Services.AddAuthorization();
        builder.Services.AddRateLimiter(options => {
            options.RejectionStatusCode = 429;
            options.AddFixedWindowLimiter("login", limit => { limit.PermitLimit = 8; limit.Window = TimeSpan.FromMinutes(1); });
            options.AddFixedWindowLimiter("speech", limit => { limit.PermitLimit = 20; limit.Window = TimeSpan.FromMinutes(1); });
        });
        builder.Services.AddSingleton<UsageBudget>();
        builder.Services.AddHttpClient<INarrator, GoogleNarrator>(c => c.Timeout = TimeSpan.FromSeconds(35));
        configure?.Invoke(builder.Services);
        var app = builder.Build();
        app.Use(async (context, next) => {
            context.Response.Headers["X-Content-Type-Options"] = "nosniff";
            context.Response.Headers["Referrer-Policy"] = "no-referrer";
            if (context.Request.Path.StartsWithSegments("/api")) {
                context.Response.Headers.CacheControl = "no-store";
                if (!app.Environment.IsDevelopment() && !context.Request.IsHttps) {
                    context.Response.StatusCode = StatusCodes.Status426UpgradeRequired;
                    return;
                }
                // Cross-origin forms cannot send this header. CORS stays disabled.
                if (HttpMethods.IsPost(context.Request.Method) && context.Request.Headers["X-Folio-Request"] != "1") {
                    context.Response.StatusCode = 403;
                    return;
                }
            }
            await next();
        });
        app.UseDefaultFiles();
        app.UseStaticFiles();
        app.UseRouting();
        app.UseAuthentication();
        app.UseAuthorization();
        app.UseRateLimiter();
        app.MapGet("/api/session", (HttpContext c) => new { signedIn = c.User.Identity?.IsAuthenticated == true });
        app.MapPost("/api/session", async (Login login, HttpContext c, IConfiguration config) => {
            var expected = config["Reader:OwnerPassword"];
            if (expected is null || expected.Length < 16) return Results.StatusCode(503);
            if (string.IsNullOrEmpty(login.Password) || !CryptographicOperations.FixedTimeEquals(
                SHA256.HashData(Encoding.UTF8.GetBytes(expected)), SHA256.HashData(Encoding.UTF8.GetBytes(login.Password)))) return Results.Unauthorized();
            var owner = new ClaimsPrincipal(new ClaimsIdentity([new Claim(ClaimTypes.Name, "owner")], "owner"));
            await c.SignInAsync("owner", owner);
            return Results.NoContent();
        }).RequireRateLimiting("login");
        app.MapPost("/api/logout", async (HttpContext c) => { await c.SignOutAsync("owner"); return Results.NoContent(); });
        app.MapPost("/api/narrate", async (Passage passage, INarrator narrator, UsageBudget budget, CancellationToken ct) => {
            if (passage.Voice is not ("cmn-CN-Wavenet-A" or "en-US-Wavenet-F") || string.IsNullOrWhiteSpace(passage.Text)
                || Encoding.UTF8.GetByteCount(passage.Text) > 1200) return Results.BadRequest();
            if (!budget.Reserve(passage.Text.EnumerateRunes().Count())) return Results.StatusCode(429);
            try {
                var audio = await narrator.Speak(passage.Text, passage.Voice, ct);
                return Results.Bytes(audio, "audio/mpeg");
            } catch (OperationCanceledException) when (ct.IsCancellationRequested) {
                return Results.StatusCode(499);
            } catch {
                return Results.Json(new { error = "Cloud narration is unavailable. Check server credentials, billing and quota." }, statusCode: 502);
            }
        }).RequireAuthorization().RequireRateLimiting("speech");
        return app;
    }
}
public record Login(string? Password);
