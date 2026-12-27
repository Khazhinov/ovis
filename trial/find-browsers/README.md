# Trial: what a person's browsers leave on macOS and Windows

Not for `main`. `find.ts` asks the product's own module (`apps/host/services/browser/own-browsers.ts`) on a throwaway machine at
each step of a person: before a browser was started, as it runs, with a second profile, with Microsoft's Playwright Extension off
and on and taken away, as it is closed and as it is killed. The profiles are made up and no account is signed in anywhere.
