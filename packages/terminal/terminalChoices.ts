/** The least and the most a terminal's text can be, in px. */
export const TERMINAL_FONT_MIN = 9;
export const TERMINAL_FONT_MAX = 22;
/** The history a device can keep of a herdr-core pane, in MB: 2 is about 1,800 rows of 120 columns, 50 about 48,000. */
export const TERMINAL_SCROLLBACK_MB_CHOICES: readonly number[] = [2, 5, 10, 20, 50];
