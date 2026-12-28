### Fixed
- The list of workspaces no longer makes the PC read every agent's conversation once a minute to
  find its pull requests: a conversation whose record has not changed is not read again, and the
  others are read one after the other with a pause between them. On a PC with many agents this
  stopped the terminals for moments, every minute.
