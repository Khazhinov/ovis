# Optional Herdr App sidebar integration

This fork can display host groups and Agent Kit limits in Ovis. Configure the local host process and restart Ovis.

* Set `OVIS_HERDR_APP_HOME` to the absolute Herdr App configuration directory accessible from the Ovis host. The space-groups mod must be installed and have groups in `shared.json`.
* Set `OVIS_HERDR_MACHINE` to the Herdr App machine key for this host. Leave it unset for unprefixed local spaces.
* For limits, install agent-limits and set `OVIS_AGENT_LIMITS_SCRIPT` to the absolute path of a **trusted** Agent Kit collector. Ovis calls it with `python3 -B` as the service user only when the mod source matches the configured machine and script. Never point this at an untrusted writable location.

The sidebar displays nested groups, status, counts and workspace labels. Guides connect each group to its children. Folding starts from the host settings. Changes in the browser stay in the current view. Search expands matching groups. Use Herdr App to edit membership and order. New spaces and spaces without a group remain accessible. Pinned entries keep their separate section.

The limits panel follows the collector's used or remaining setting. It shows reset times in the browser time zone and dims stale data. The visible client refreshes every ten seconds. Groups and limits fall back independently if unavailable. Neither is shared with watch-only clients or bridged machines.

On a phone, tap the gauge next to the menu for a separate panel. In the sidebar, quotas stay below the adjustable agent list. The provider icon groups related rows, including Antigravity model pools and Flow credits. Reset labels include the weekday, date and time. After authentication, both requests start before the workspace view finishes loading.
