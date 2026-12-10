# Levity

**A calm, visual agent chat for the Antigravity CLI (`agy`) in VS Code – with a real overview of every agent at work.**

> **Preview.** Levity is young: expect rough edges, and please report them.
>
> Levity is an independent open-source project. It is **not affiliated with, endorsed by or sponsored by Google or Anthropic.**
> "Antigravity" and "Gemini" are trademarks of Google LLC.

<!-- TODO: GIF of the chat with subagent cards and the agent map -->

## Why Levity

When agy hands work to subagents, a team or a swarm, the terminal shows little of it.
Levity makes it visible:

- **Subagent cards** right in the chat: live steps, status, model, tokens – nested agents included.
  Restart a subagent with a different model (inherit, Flash Lite, Flash, Pro).
- **Agent map**: a live tree of the main agent and all subagents, with messages flowing between them.
- **Goal mode** (`/goal`): a goal bar with status, running time and pause / continue / end.
- **Teamwork** (`/teamwork`) and **swarm** (`/swarm`) views: members, their status and model, and the swarm's message board.
  *Experimental – see below.*

## Everything else

- **Sidebar**: account and live quota (5-hour and weekly), searchable session list, MCP servers, plugins and schedules.
- **Plugins & MCP servers**: browse agy's official and partner plugin catalogs (search, categories, recommendations
  for developers) and a curated list of proven MCP servers – install with one click (`/plugins`).
- **Chat in an editor tab**: Markdown, thinking, tool calls, permission cards, plans, diffs in VS Code's diff view.
- **Composer**: model, mode and thinking level; `@` files; the active file, selection and problems as context chips;
  paste or drop images; queued messages shown while agy works.
- **Slash menu** with search and Tab completion: all agy commands plus Levity commands such as
  `/model`, `/export`, `/log`, `/changes`, `/prompts`.
- **Changed files** after every answer, with diff and undo.
- **Quota warning** before you send to a model with no quota left.
- Export as Markdown, command log, prompt library, tokens per answer, notifications, accent colours,
  setup assistant for installing and signing in to agy.
- English and German.

## Requirements

- VS Code 1.90 or newer.
- The [Antigravity CLI](https://antigravity.google/docs/cli) (`agy`) 1.5 or newer, signed in.
  Levity does **not** ship `agy`. It finds your installation (PATH, `%LOCALAPPDATA%\agy\bin`, `~/.gemini/bin`, `~/.local/bin`)
  or uses the `levity.agyPath` setting. If agy is missing, the sidebar guides you through installing it.

## How it works – and what is unofficial

Levity starts `agy acp` and talks to it over the open [Agent Client Protocol](https://agentclientprotocol.com).
Chat, tools, permissions, models and sessions all use this official interface.

**The agent views use undocumented data.** Subagent cards, the agent map, teamwork and swarm views read agy's internal
folder `~/.gemini/antigravity-cli/brain/…/.system_generated/`. It is not a public API and may change with any agy update.
Levity was tested with **agy 1.5.27** and checks the folder's structure before using it:

- Unknown structure → the agent views are hidden with a short note ("not available with this agy version"); the chat keeps working.
- Other agy versions are tried, but count as untested.

Levity only **reads** this folder; it never writes to it.

**Experimental:** the teamwork and swarm views were only tested briefly and are marked as experimental in the UI.

## Privacy

- **No telemetry.** Levity collects no usage data and contacts no server of its own.
- The only network access by Levity itself: when you open **Plugins & MCP servers**, it downloads agy's public
  plugin catalogs from `www.gstatic.com` (the same files `agy plugin install` uses). Nothing is sent along.
- Your prompts go only to agy, which talks to Google's services under your account.
- Settings and saved prompts stay in VS Code's local storage.

## Settings

| Setting | Default | |
|---|---|---|
| `levity.agyPath` | – | Path to `agy`, if it is not found automatically |
| `levity.defaultModel` / `levity.defaultMode` | – / `default` | Model and mode for new sessions |
| `levity.notifications` | `true` | Notify when a longer answer finishes or agy needs permission while VS Code is in the background |
| `levity.accent` | `feather` | Accent colour: feather, ocean, forest, sunset, mono |

## Support

Levity is free. If it makes your day better, you can sponsor the project. ♥
<!-- TODO: sponsor link once the account exists -->

## License

MIT
