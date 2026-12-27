# Trial: the compiled Ovis and the person's own browser

Not for `main`. It answers one question on each platform that a release is built for: does the compiled `ovis-server`
connect to a browser that a person uses, through Microsoft's published Playwright Extension,

- with `playwright-core` 1.66.1 compiled in (`own-probe.ts`), and
- without it, by the extension's own words, which are Chrome's DevTools Protocol over a WebSocket of the same PC (`own-direct.ts`)?

`box.ts` plays the person in a throwaway machine: a browser with a profile of its own, a made-up site, no account anywhere.
The extension's key is made there and never printed.
