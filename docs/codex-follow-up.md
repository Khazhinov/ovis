# Sending a queued Codex follow-up

For a terminal-backed Codex turn, **Send now** appears in the input line or Chat when the
live composer is empty and the native queue shows one follow-up
with the Shift+Left edit hint. During context compaction the button waits for work to
resume for up to two minutes. Use **Cancel** to stop waiting. The same compact action
also works while Codex displays its approval review status. It cannot answer a prompt.
Wrapped previews are supported. A shortened preview must match exactly one longer
message still waiting in this pane.

Ovis asks Codex to recall the item with Shift+Left. It sends Enter only after seeing the
same text in the live composer. It does not press Escape or paste a second copy. If the
screen changes or the draft cannot be verified within two seconds, check the terminal.
The text may be waiting in the composer. Questions, multiple entries, ambiguous previews,
commands and custom key bindings are left for manual handling. Codex decides when it
can consume a submitted message. This action does not change the separate Ovis queue.
