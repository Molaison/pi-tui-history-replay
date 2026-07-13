# pi-tui-history-replay

A Pi extension that keeps the interactive transcript in chronological order across context compaction:

```text
former turns → compaction summary → new turns
```

Pi still sends only the compaction-aware context to the LLM. The extension changes the TUI display path, not the model context.

## Install

Copy or symlink the extension into Pi's global extension directory:

```bash
ln -s /path/to/pi-tui-history-replay/tui-history-replay.ts \
  ~/.pi/agent/extensions/tui-history-replay.ts
```

Then run `/reload` in the active Pi session.

## Behavior

- Renders the full active branch using Pi's native message and tool components.
- Preserves compaction summaries at their chronological position.
- Hides legacy `tui-history-replay` custom entries created by older versions.
- Does not append new replay entries.
- Keeps `SessionManager.buildSessionContext()` unchanged, so old raw turns do not return to the LLM context.

## Compatibility

Validated against Pi `0.80.6`. The live-compaction path relies on that version's ordering of `session_compact` followed by the interactive `compaction_end` rebuild.
