using System.Globalization;

// A single personal API instance reserves characters before contacting Google.
// Keep the counter on a persistent volume. Failures reserve budget conservatively.
public sealed class UsageBudget(IConfiguration config)
{
    readonly object gate = new();
    public bool Reserve(int count)
    {
        lock (gate)
        {
            var dir = config["Reader:UsageDirectory"] ?? ".usage";
            Directory.CreateDirectory(dir);
            var path = Path.Combine(dir, DateTime.UtcNow.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) + ".count");
            var used = File.Exists(path) ? int.Parse(File.ReadAllText(path), CultureInfo.InvariantCulture) : 0;
            var limit = config.GetValue("Reader:DailyCharacters", 20000);
            if (used < 0 || (long)used + count > limit) return false;
            File.WriteAllText(path + ".tmp", (used + count).ToString(CultureInfo.InvariantCulture));
            File.Move(path + ".tmp", path, true);
            return true;
        }
    }
}
