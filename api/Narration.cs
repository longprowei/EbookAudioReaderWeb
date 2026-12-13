using Google.Apis.Auth.OAuth2;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;

public record Passage(string? Text, string? Voice);
public interface INarrator
{
    Task<byte[]> Speak(string text, string voice, CancellationToken cancellation);
}

public sealed class GoogleNarrator(HttpClient http, IConfiguration config) : INarrator
{
    public async Task<byte[]> Speak(string text, string voice, CancellationToken cancellation)
    {
        var credential = (await GoogleCredential.GetApplicationDefaultAsync(cancellation))
            .CreateScoped("https://www.googleapis.com/auth/cloud-platform");
        var token = await ((ITokenAccess)credential).GetAccessTokenForRequestAsync(cancellationToken: cancellation);
        using var request = new HttpRequestMessage(HttpMethod.Post, "https://texttospeech.googleapis.com/v1/text:synthesize");
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        var project = config["Google:QuotaProject"] ?? credential.QuotaProject;
        if (!string.IsNullOrWhiteSpace(project)) request.Headers.Add("x-goog-user-project", project);
        request.Content = JsonContent.Create(new {
            input = new { text },
            voice = new { languageCode = voice[..voice.IndexOf("-Wavenet", StringComparison.Ordinal)], name = voice },
            audioConfig = new { audioEncoding = "MP3", speakingRate = 1.0 }
        });
        using var response = await http.SendAsync(request, cancellation);
        response.EnsureSuccessStatusCode();
        using var body = await JsonDocument.ParseAsync(await response.Content.ReadAsStreamAsync(cancellation), cancellationToken: cancellation);
        return body.RootElement.GetProperty("audioContent").GetBytesFromBase64();
    }
}
