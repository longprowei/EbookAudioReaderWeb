# Working on Ink & Echo

Read [DECISIONS.md](DECISIONS.md) before changing the app. It records the owner's scope, the reasons for the design, known regressions and open verification work. Use [README.md](README.md) for setup and test commands.

- Match verification to the change. For example, test a parser change against the Chinese encoding fixtures and the affected book. Test a playback change with the counted fake provider, including a jump during loading and a cached replay.
- When the owner changes a decision, update the affected entry in `DECISIONS.md` in the same change. Record what changed and why. Update the README if setup or operation changed.
- When a real test finds a limitation or resolves a pending check, update the dated verification record with the observed result and environment. Distinguish fake-provider, live-provider and physical-device evidence.
