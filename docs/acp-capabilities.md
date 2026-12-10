# agy ACP – Fähigkeitsmatrix (Phase 0)

Gemessen am 2026-12-09 mit `agy acp` 1.5.27 („Antigravity ACP Server“) über rohes JSON-RPC (NDJSON/stdio),
Skript: `scripts/acp-probe.mjs`. Rohprotokolle liegen lokal in `probe-output/` (nicht im Repo, enthalten Pfade).

**Ergebnis: GO.** Alles, was die Erweiterung braucht, ist vorhanden.

## Handshake
| Punkt | Befund |
|---|---|
| `initialize` | protocolVersion 1. `loadSession: true`. `sessionCapabilities`: resume, close, load, **list**, additionalDirectories, fork |
| Prompt-Inhalte | image, audio, embeddedContext |
| Auth | `authMethods`: oauth-personal, oauth-business, gemini-api-key, agent-platform. Bereits angemeldet → kein `authenticate` nötig. `auth.logout` vorhanden |
| `_meta.antigravity` | tier, systemPrompt.append, autoReview. `session/new` liefert `_meta.antigravity.tier` (z. B. „Google AI Pro“) → Anzeige im Konto-Bereich |
| Hinweis | Manche Felder kommen doppelt (camelCase **und** snake_case). Wir lesen camelCase |

## Sitzung
| Punkt | Befund |
|---|---|
| `session/new {cwd, mcpServers}` | liefert `sessionId`, `models` (availableModels + currentModelId), `modes`, `configOptions` |
| Modell | `session/set_model` (Varianten-IDs wie `claude-sonnet-5-5-low`) **und** `session/set_config_option` mit `configId: "model"` (Basis-IDs wie `claude-sonnet-5-5`) |
| Denkstufe | configOption `thought_level`: low / medium / high / xhigh („Extra“) |
| Modus | configOption/Modes `mode`: default, accept-edits, auto, plan |
| `session/list` | ✅ `{sessions:[{sessionId, cwd, title, updatedAt}]}`. Damit entfällt der eigene Index (höchstens als Cache) |
| Titel | kommt automatisch per `session_info_update {title}` kurz nach dem ersten Prompt |
| `session/cancel` | ✅ laufender Prompt endet mit `stopReason: "cancelled"` |
| Prompt-Ende | `{stopReason: "end_turn", usage:{inputTokens, outputTokens, cachedReadTokens, thoughtTokens, totalTokens}}` |

## session/update – beobachtete Arten
| sessionUpdate | Inhalt | UI |
|---|---|---|
| `agent_message_chunk` | `content:{type:"text", text}`. Markdown inkl. `file:///`-Links | gestreamte Antwort, Links klickbar |
| `tool_call` / `tool_call_update` | `toolCallId, name, kind (execute/edit/read/…), title, status (in_progress/pending/completed/failed), rawInput, rawOutput, locations[], content[]` | ToolCallBlock mit IN/OUT, Status-Punkt |
| Edit-Inhalt | `content:[{type:"diff", path, newText, (oldText)}]` | Diff-Ansicht |
| Execute-Inhalt | `rawInput.CommandLine`, `rawOutput:{output, exit_code}` | IN = Befehl, OUT = Ausgabe |
| `usage_update` | `{used, size}` (Kontextfenster, z. B. 14 844 / 1 000 000) | Kontextanzeige im Composer |
| `available_commands_update` | Slash-Befehle (goal, compact, schedule, browser, plan, grill-me, teamwork, learn, boost …) | `/`-Menü im Composer |
| `config_option_update` | aktuelle configOptions | Modell-/Modus-/Denkstufen-Auswahl synchron halten |
| `session_info_update` | `{title}` | Tab-Titel + Sitzungsliste |
| `agent_thought_chunk` | in diesem Lauf nicht aufgetreten (Sonnet low, thoughtTokens 0); bei höheren Denkstufen erwartet | ThoughtBlock |

## Anfragen des Agenten an den Client
| Methode | Befund |
|---|---|
| `session/request_permission` | ✅ für execute **und** edit. `options`: nur `allow` (allow_once) / `deny` (reject_once). Bei edit enthält `toolCall.content` den Diff → Diff **vor** der Freigabe zeigen |
| `fs/read_text_file`, `fs/write_text_file` | ❌ nicht genutzt, obwohl angeboten: agy liest/schreibt selbst. → Für „vorher/nachher“ verwenden wir `oldText`/`newText` aus dem diff-Inhalt bzw. merken uns den Dateistand bei `pending` |
| `terminal/*` | nicht angeboten (terminal:false). agy führt Befehle selbst aus |

## Stolperstellen
- **Pfadformate gemischt:** `C:\…`, `C:/…` und `/C:/…` im selben Ablauf → zentral normalisieren (`/C:/` → `C:/`, dann `vscode.Uri.file`).
- `title` von Edit/Read wechselt von „File hello.txt“ auf „File /C:/…/hello.txt“ → Anzeige-Titel selbst aus `locations[0].path` (Dateiname) bilden.
- Doppelte Felder (camelCase/snake_case) ignorieren.
- Gemini-Wochenkontingent kann 0 % sein → Fehler beim Prompt sauber anzeigen, Modellwechsel anbieten.
