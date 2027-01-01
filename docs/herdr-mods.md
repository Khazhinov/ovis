# Optional Herdr App sidebar integration

This fork can display host groups and Agent Kit limits in Ovis. Configure the local host process and restart Ovis.

* Set `OVIS_HERDR_APP_HOME` to the absolute Herdr App configuration directory accessible from the Ovis host. The space-groups mod must be installed and have groups in `shared.json`.
* Set `OVIS_HERDR_MACHINE` to the Herdr App machine key for this host. Leave it unset for unprefixed local spaces.
* For limits, install agent-limits and set `OVIS_AGENT_LIMITS_SCRIPT` to the absolute path of a **trusted** Agent Kit collector. Ovis calls it with `python3 -B` as the service user only when the mod source matches the configured machine and script. Never point this at an untrusted writable location.

The sidebar displays nested groups, status, counts and workspace labels. Guides connect each group to its children. Folding starts from the host settings. Changes in the browser stay in the current view. Search expands matching groups. Use Herdr App to edit membership and order. New spaces and spaces without a group remain accessible. Pinned entries keep their separate section.

The limits panel follows the collector's used or remaining setting. It shows reset times in the browser time zone and dims stale data. The visible client refreshes every ten seconds. Groups and limits fall back independently if unavailable. Neither is shared with watch-only clients or bridged machines.

Limits sit in the sidebar footer above the controls. On wide screens with a mouse they stay visible. On phones, including landscape, tap the heading to hide limits or the gauge to toggle them. They start visible. The browser remembers the choice across drawer closes and reloads, independently of the desktop view. The provider icon groups related rows, including Antigravity model pools and Flow credits. Resizing the agent list leaves the limits in place. Above each bar, a muted period and the percentage stay together on the left. The smaller reset timestamp sits on the right. On narrow screens the timestamp can wrap to a second line. It uses the browser's regional settings for the weekday, numeric date and local time, including the hour cycle. After authentication, both requests start before the workspace view finishes loading. During refresh the host can reuse its previous sample for up to a minute after cache expiry.

With Agent Kit 0.1.10 or later, use the space menu to add or remove a star. The footer star filters the existing group tree, including pinned spaces in their original folders. Tap again to restore normal folds. A star on an agent identifies its space. Closing an agent leaves its space starred. Pins are independent.

Only the local driver can change a live space. Ovis and Herdr App share machine-qualified space IDs in `space-favorites.json` in the configured Herdr App directory. Grant the service write access there only if trusted. Old terminal labels are ignored. When upgrading, star the corresponding spaces before closing the old terminals.

Agent rows show the full folder path even in compact mode. A Kit worker also shows the caller's path when its tool and owner labels identify a visible pane in another space. With Agent Kit 0.2.4 and the image usage source configured, the Flow row separates remaining video credits from local image use in active 24-hour windows. Tap it for model details. Local counts can miss activity on other clients.
