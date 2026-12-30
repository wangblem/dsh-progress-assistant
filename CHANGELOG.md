# Changelog

## 0.2.0 — 2026-12-30

### Added

- “汇报守门” (`guardReport`, default on): after a progress notice is injected, the host watches `agent/assistant-stream` for meaningful visible assistant text (≥ 8 non-whitespace characters in `text-delta`). If the model calls an ordinary tool first, that one call is denied with a “report first, then act” reminder. Limit: one interception per notice; `ask_user_question`, `request_participation` and nested tool calls are exempt; if the host does not publish assistant streams, the guard stays inert and the prompt still applies.
- A settings checkbox and explanatory note for the guard in the right-side settings form (persisted as `guardReport` in the local state file).
- Deterministic tests for the watchdog: silence notice, hard-stall notice, `autoRecover` cancel + follow-up, the one-recovery-per-user-turn limit, and the report guard's allow/deny/exemption/off paths.

### Changed

- All four progress notices (threshold, silence, hard stall, recovery) now share one hard “must report before acting” instruction block; the test suite asserts the wording on each path. (Local 2026-12-26 update, first shipped in 0.2.0.)
- `engines.dsh` is widened to `>=0.3.0-rc.5 <0.5.0-0`; verified active on DSH 0.4.0-rc.2. The guard requires a host that publishes `agent/assistant-stream`.
- README, known limitations and verification notes updated for the guard and the new tests.

## 0.1.0 — 2026-12-24

Initial public release: progress check-ins (threshold, silence and hard-stall notices; optional experimental `autoRecover`) and a local participation inbox with `request_participation`, HTTP API and right-side UI.
