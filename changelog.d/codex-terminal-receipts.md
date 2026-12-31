### Fixed
- With `OVIS_CODEX_SEND_NOW_INTERRUPT=0`, **Send now** can clear a pending terminal message
  when Codex records one matching user item in the same thread within two minutes. Keep
  ambiguous messages for manual review and never type a second copy.
