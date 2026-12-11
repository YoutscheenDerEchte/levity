# Levity

**A calm, visual agent chat for the Antigravity CLI (`agy`) in VS Code – with a real overview of every agent at work.**

![Levity: three subagents review a project in parallel – live agent cards in the chat, the agent map with a nested subagent and the messages between agents on the right, hover cards with model, definition and brief](media/screenshots/hero.gif)

> Found a bug or missing something? Please report it
> (sidebar → bug icon, or **Levity: Report a Problem** – opens a GitHub issue with your versions filled in).
>
> Levity is an independent open-source project. It is **not affiliated with, endorsed by or sponsored by Google or Anthropic.**
> "Antigravity" and "Gemini" are trademarks of Google LLC.

## Why Levity

When agy hands work to subagents, a team or a swarm, the terminal shows little of it.
Levity makes it visible:

- **Subagent cards** right in the chat: live steps, status, model, tokens – nested agents included.
  Restart a subagent with a different model (inherit, Flash Lite, Flash, Pro).
- **Agent map**: a live tree of the main agent and all subagents, with messages flowing between them.
- **Goal mode** (`/goal`): a goal bar with status, running time and pause / continue / end.
- **Teamwork** (`/teamwork`) and **swarm** (`/swarm`) views: members, their status and model, and the swarm's message board.
  *Experimental – see below.*
- **Swarm replay**: replay a finished session as a timeline – one lane per agent, every step and message, play/pause and
  a scrubber. Export it as a single HTML file to share (paths in your workspace and home folder are shortened).
- **Swarm watchdog**: warns when a subagent repeats the same tool call, stalls for 10 minutes or burns tokens unusually fast –
  with one click to restart it on Flash Lite, stop the answer or open the agent map.
- **Quota receipt** after each answer: how much of the 5-hour and weekly quota it used, and which agent used the tokens.
  Optional budget per answer (`levity.answerBudget`).
- **Agent Studio**: create custom subagents with a form instead of hand-written Markdown (model, tools, shell policy,
  instructions) and give each agent its own MCP servers, plugins and skills. Build team presets in a form and on a
  visual board side by side: members run in parallel or after each other, branch with "Then" / "In parallel", and
  connections can be dragged, cut and re-wired like in a node editor. Your agents and teams have their own section in the
  sidebar: **Run** starts a team right there, a click opens an agent or team in the Studio.
- **Project page**: every session has a button that opens its project in a tab – rules (`AGENTS.md`, `GEMINI.md`,
  `.agents/rules`), agents and teams, skills and workflows, MCP servers, plugins and config files, the agy project with its
  permissions, and every session with its brain folder: a readable log per agent and subagent, step outputs, scratch files
  and uploads.

Hover any agent – in the chat or on the map – to see its model, its brief and its definition, and to restart it with another model:

![Hover cards on the agent map and in the chat: model, restart with another model, agent definition and brief](media/screenshots/agents-hover.gif)

## See it in action

**Agent Studio and team presets** – start a saved team with one click; the quota receipt shows what the answer cost, per agent:

![Agent Studio: a custom agent and a team preset, the team runs as two parallel subagents, then the quota receipt lists the cost per agent](media/screenshots/team.gif)

**Swarm replay** – one lane per agent, every step and every message, at up to 4× speed:

![Swarm replay of a finished team session: timeline with one lane per agent, step details and the messages between agents](media/screenshots/replay.gif)

**Fix with agy** – straight from the light bulb on a TypeScript error:

![Quick fix "Fix with agy" on a type error in cart.ts; agy reads the file, fixes the line and the diff shows up in the chat](media/screenshots/fix.gif)

**Full-text session search** – finds words in your prompts and in agy's answers:

![Typing "missing tests" in the sidebar search finds the matching session with a highlighted snippet](media/screenshots/search.gif)

## Screenshots

<table>
  <tr>
    <td><img src="media/screenshots/chat-dark.png" alt="Chat with a side-by-side diff, terminal output with exit badge and changed-files card"></td>
    <td><img src="media/screenshots/chat-light.png" alt="The same chat in a light theme"></td>
  </tr>
  <tr>
    <td><img src="media/screenshots/agent-map.png" alt="Agent map with a nested team of subagents"></td>
    <td><img src="media/screenshots/slash-menu.png" alt="Slash menu with Levity and agy commands"></td>
  </tr>
  <tr>
    <td colspan="2"><img src="media/screenshots/catalog.png" alt="Plugins & MCP servers catalog"></td>
  </tr>
</table>

## Everything else

- **Sidebar**: account and live quota (5-hour and weekly), searchable session list, agents & teams, MCP servers, plugins,
  skills and schedules.
- **Plugins & MCP servers**: browse agy's official and partner plugin catalogs (search, categories, recommendations
  for developers) and a curated list of proven MCP servers – install with one click (`/plugins`). **Add your own**:
  any MCP server (URL or command, with headers or environment variables), plugin or skill from a URL, a GitHub address
  or a folder.
- **Chat in an editor tab**: Markdown, thinking, tool calls, permission cards, plans, diffs in VS Code's diff view.
  Compact terminal blocks (folded when they succeed, exit-code badge, no filler lines); paths shown relative to the
  workspace. The running prompt stays pinned at the top while the answer scrolls.
- **Composer**: model, mode and thinking level; `@` files; the active file, selection and problems as context chips;
  paste or drop images; queued messages shown while agy works.
- **Slash menu** with search and Tab completion: all agy commands plus Levity commands such as
  `/model`, `/export`, `/log`, `/changes`, `/prompts`.
- **Side-by-side diffs in the chat**: old left, new right, changed words highlighted. "Show diff" opens the whole file
  in VS Code's diff view; optionally also with **Accept** / **Reject** when agy asks for permission.
- **Changed files** after every answer, with diff and undo.
- **Quota warning** before you send to a model with no quota left; new sessions switch to a model that still has quota.
  **Run when quota is back**: Levity keeps the message and sends it automatically after the reset.
- **Quota forecast** in the sidebar: "At this pace: empty Saturday 06:00".
- **Context meter**: click it to compact the conversation (`/compact`); it turns orange from 80 %.
- **Full-text session search**: the sidebar search also finds words in your prompts and agy's answers, with a snippet.
- **Editor markers** for lines agy changed (gutter and scrollbar) and a **Fix with agy** quick fix on problems.
- **Remote Control**: continue your agy sessions in the browser at [antigravity.google.com](https://antigravity.google.com) –
  also on your phone – with the same Google account (`agy remote-control`). Started and stopped from the sidebar.
- **Account help**: when Google rejects an account ("Eligibility check failed"), Levity explains why and links to the fix.
- Export as Markdown, command log, prompt library, tokens per answer, notifications, accent colours,
  setup assistant for installing and signing in to agy.
- English, German, Spanish and Simplified Chinese – follows VS Code or set `levity.language`.

## Requirements

- VS Code 1.90 or newer.
- The [Antigravity CLI](https://antigravity.google/docs/cli) (`agy`) 1.5 or newer, signed in.
  Levity does **not** ship `agy`. It finds your installation (PATH, `%LOCALAPPDATA%\agy\bin`, `~/.gemini/bin`, `~/.local/bin`)
  or uses the `levity.agyPath` setting. If agy is missing, the sidebar guides you through installing it.

## How it works – and what is unofficial

Levity starts `agy acp` and talks to it over the open [Agent Client Protocol](https://agentclientprotocol.com).
Chat, tools, permissions, models and sessions all use this official interface.

**The agent views use undocumented data.** Subagent cards, the agent map, teamwork and swarm views, the swarm replay,
the watchdog, quota receipts and the full-text search read agy's internal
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
- **Remote Control** is off until you start it. agy then runs a background service that connects this computer to
  Antigravity Remote Control for your Google account, until you stop it or sign out of your computer.
- A **replay export** is a local HTML file you save yourself. It contains the session's prompts and answers – check it before you share it.
- Settings and saved prompts stay in VS Code's local storage.

## Development

```sh
npm ci
npm run typecheck && npm test
npm run package          # builds levity-<version>.vsix
npm run tour             # opens an isolated VS Code with the newest .vsix and saves screenshots to .tour/shots
npm run tour -- --live   # … including a real agy prompt (uses quota; the session is deleted afterwards)
npm run check:brain      # after an agy update: does agy's brain folder still look the way Levity reads it?
```

## Settings

| Setting | Default | |
|---|---|---|
| `levity.agyPath` | – | Path to `agy`, if it is not found automatically |
| `levity.defaultModel` / `levity.defaultMode` | – / `default` | Model and mode for new sessions |
| `levity.defaultThinking` | – | Thinking level for new sessions (low, medium, high), also for team presets and "Fix with agy" |
| `levity.openDiffOnEdit` | `false` | Also open whole-file diffs in editor tabs: Accept / Reject when agy asks to change a file, Undo after files agy changed without asking |
| `levity.notifications` | `true` | Notify when a longer answer finishes or agy needs permission while VS Code is in the background |
| `levity.accent` | `feather` | Accent colour: feather, ocean, forest, sunset, mono |
| `levity.quotaReceipts` | `true` | Show a quota receipt after each answer |
| `levity.answerBudget` | `0` | Warn when one answer uses more than this % of a weekly quota (0 = off) |
| `levity.watchdog` | `true` | Warn about subagents that loop, stall or burn tokens fast |
| `levity.highlightAgentChanges` | `true` | Mark lines agy changed in the editor gutter and scrollbar |
| `levity.fixWithAgy` | `true` | Offer "Fix with agy" as a quick fix on problems |
| `levity.language` | `auto` | Language of the Levity interface: auto (VS Code), en, de, es, zh-cn |
| `levity.startAnimation` | `true` | Show the logo animation when the sidebar opens for the first time |

## Support

Levity is free. If it makes your day better, you can support the project on
[Ko-fi](https://ko-fi.com/levity_youtscheen). ♥

## License

MIT
