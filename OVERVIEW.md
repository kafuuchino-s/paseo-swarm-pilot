# Swarm Pilot

Swarm Pilot adds a strategy selector and optional per-role child model preferences to top-level interactive Paseo sessions so root agents follow structured multi-agent collaboration patterns through [Paseo native orchestration](https://paseo.sh/docs/orchestration).

## How it works

The plugin exposes one entry point in drafts, the New workspace screen, and active top-level agent composers. Opening it lets you pick a collaboration strategy, a default child model and thinking level, and optional overrides for three child roles:

- **Executor (`executor`)**: implementation, code edits, and tests.
- **Reviewer / Auditor (`reviewer`)**: code review, independent verification, and empirical audit (strictly read-only by default; only Boost DeepCoder Stage 2 is explicitly authorized to edit code and re-run full verification to close real gaps).
- **Researcher (`researcher`)**: read-only search, codebase exploration, and analysis.

When a top-level interactive agent session opens with system prompt and tool capabilities, the plugin appends a short instruction and registers one read-only tool, `pilot_policy`. On each new user request or native Paseo notification, the root agent calls `pilot_policy({})` to read the current strategy instructions together with live catalog-verified `childLaunch` and `roleLaunches` launch data.

Host-wide defaults can be configured under **Settings → Plugins → Swarm Pilot** (default strategy, default child model and thinking level, and optional role defaults). Every new conversation on that host inherits those defaults automatically, while per-conversation choices saved in the session's Paseo metadata (`swarm-pilot.*`) still override them without changing the main agent or existing children. Switching strategies or toggling Off/Persistent preserves saved model and role preferences. If any configured model or thinking option becomes unavailable or incompatible in the live provider catalog, `pilot_policy` returns `blocked: true` only for the affected slot so the root pauses dispatching that role instead of silently substituting another model.

## Setup

- Requires Paseo 0.21.1 or later (desktop, web, iOS, and Android).
- Requires no external accounts, API keys, local binaries, or build steps.
- Uses the agent providers and models already configured in your Paseo daemon.
- UI language follows Paseo's **Settings → Language** setting (English default and Simplified Chinese).

## Strategies

| Strategy | Intended use and workflow |
| --- | --- |
| Off | Disables Swarm Pilot guidance; does not stop already dispatched children. |
| Smart (Recommended) | Routes each new request once using mutually exclusive boundaries (Solo, Ultra, Persistent, Orchestrator, Swarm, Orchestrator + Swarm, or Boost) without re-routing on notifications. |
| Ultra | 2–3 lightweight uncoupled parallel slices while the root works alongside; avoids splitting sequential work and separates read-only exploration, interface convergence, conflict-free edits, and verification. |
| Persistent | Local long-running follow-up without delegation; distinguishes healthy slow builds/tests from genuine stalls, coalesces missed wakeups, and uses authorized native `create_heartbeat` or `create_schedule` monitors. |
| Orchestrator | Single-track planned edits; root stays read-only planner/final reviewer, dispatches implementation to one `executor` and verification to a strictly read-only `reviewer`, looping defects via an open-issues ledger (default cap 2 rounds). |
| Swarm | Multi-slice conflict-free parallelism; root stays a brief hands-off coordinator, prefers conflict-free slices in the workspace (never in-place branch switches in a shared tree; uses separate git worktrees or authorized workspaces when collisions are possible), and pairs ~1 strictly read-only `reviewer` per 2–4 authors. |
| Orchestrator + Swarm | Large multi-owner work combining read-only architecture/acceptance gates, bounded 2-round fix-review loops, multi-author parallelism, an optional shared truth record for complex teams, and code review vs. empirical audit separation. |
| Boost | High-risk single-target work running two fresh sequential children: DeepCoder (`executor` Stage 1, then `reviewer` Stage 2 authorized to challenge, fix real gaps, and re-verify) or DeepInvestigator (strictly read-only `researcher` → `reviewer` adversarial verification). |

## Capabilities, data access, and limitations

- **Data access and transmission**: Host defaults are saved locally through Paseo's plugin settings API (`defaults`), and per-conversation overrides are saved in Paseo session metadata (`swarm-pilot.*`). Strategy instructions, resolved preferences, and `pilot_policy` tool outputs (including resolved provider/model IDs and thinking options from your daemon's provider catalog) are injected into or returned to the active agent conversation and therefore sent to the agent/model provider(s) you use in Paseo. Storing preferences locally does not mean that data stays on the daemon host.
- **No external network or host side effects**: The plugin makes no external network requests, runs no subprocesses, reads no credentials or workspace files, installs no software, and does not create, modify, or cancel agents itself.
- **Guidance only**: Swarm Pilot provides prompt and tool guidance rather than runtime enforcement. All delegation, progress tracking, permission approvals, and notifications use Paseo's native Subagents and built-in Paseo tools.
- **Scope**: Child sessions, background sessions, detached sessions, and sessions without `appendSystemPrompt` or tool support do not receive `pilot_policy`. Reloading the plugin does not interrupt running turns; metadata changes apply on the next `pilot_policy` call.
