// Separate executable used only by Playwright. It cannot contact the cloud.
var temp = Directory.CreateTempSubdirectory("ink-and-echo-test-");
var builder = WebApplication.CreateBuilder(new WebApplicationOptions {
    EnvironmentName = "Development", WebRootPath = Path.GetFullPath("../../web/dist")
});
builder.WebHost.UseUrls("http://127.0.0.1:5189");
builder.Configuration.AddInMemoryCollection(new Dictionary<string,string?> {
    ["Reader:OwnerPassword"] = "test-owner-access-only",
    ["Reader:UsageDirectory"] = temp.FullName,
    ["Reader:DailyCharacters"] = "2000"
});
var fake = new FixtureNarrator();
var app = ReaderApi.Build(builder, services => services.AddSingleton<INarrator>(fake));
app.MapGet("/fixture/calls", () => fake.Count);
try { app.Run(); } finally { temp.Delete(true); }

sealed class FixtureNarrator : INarrator
{
    public int Count;
    public async Task<byte[]> Speak(string text, string voice, CancellationToken cancellation)
    {
        Interlocked.Increment(ref Count);
        if (text == "模拟故障。") throw new HttpRequestException();
        return await File.ReadAllBytesAsync(Path.Combine(AppContext.BaseDirectory, "tone.mp3"), cancellation);
    }
}
