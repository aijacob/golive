# golive with Claude Code and other agents

Coding agents are fast at building a site and bad at noticing the `.env` it left in `public/`. golive gives them a second opinion in three ways.

## 1. Stop hook: no "done" while the site is NO-GO

`golive gate` reads the Stop hook payload from Claude Code, scans your local site and, if the verdict is NO-GO, answers with `{"decision": "block", "reason": "..."}`. Claude receives the top five problems with their fixes and keeps working.

```bash
npx github:aijacob/golive init --hook
```

That adds this to `.claude/settings.json`:

```json
{
  "hooks": {
    "Stop": [
      { "hooks": [{ "type": "command", "command": "npx -y github:aijacob/golive gate", "timeout": 120 }] }
    ]
  }
}
```

Set the address to scan in `golive.config.json` (`"url": "http://localhost:3000"`), or put it in the command: `npx -y github:aijacob/golive gate ./dist`.

Safety rails:

- If Claude is already continuing because of this hook (`stop_hook_active` is true), the gate lets it stop. One nudge, never a loop.
- If the target cannot be reached (dev server not running), the gate does nothing.
- Add `--min-score 80` to the command to block on CAUTION too.

## 2. MCP server

```bash
claude mcp add golive -- npx -y github:aijacob/golive mcp
```

For Claude Desktop, Cursor or other clients, add a stdio server with command `npx` and args `["-y", "github:aijacob/golive", "mcp"]`.

| Tool | Returns |
|---|---|
| `golive_scan` | Score, verdict, category scores, detected trackers and `fixFirst` findings with fixes. `all: true` adds passes. |
| `golive_fix_plan` | The same markdown plan `golive fix` writes |
| `golive_compare` | Head-to-head of two targets |
| `golive_roast` | Roast lines and the closing verdict |

Every tool accepts a URL, a localhost address or a folder path, and an optional `profile`.

## 3. Fix plan file

```bash
npx github:aijacob/golive fix ./dist
claude "Read GOLIVE_FIXES.md and fix the issues in order."
```

Or `npx github:aijacob/golive fix ./dist --claude` to start that session directly. The plan tells the agent to make the smallest change, never invent legal text or prices, and list anything outside the repo (DNS, hosting dashboards, rotating leaked keys) under "Needs a human".
