### Added
- **Settings → Browser** in the new Ovis screens says for each PC which browser web pages open in, for you and for its
  agents: Chrome, Edge, Brave or Chromium, whichever is installed there. You can choose it over an open page too, by the
  name of its browser. The windows and sign-ins that you use in it yourself are not used. Each browser keeps sign-ins of
  its own: in another one you sign in to sites again, and once you change back the earlier ones are still there. An open
  page stays where it is. Until you choose, a PC stays with the browser it has, also where another is installed later.

### Fixed
- Web pages open on a Windows PC that has Brave or Chromium alone, and on a Linux PC where Brave's command is `brave` or
  Edge's is `microsoft-edge-stable`. Before this, Ovis did not find them.
- Where the browser of a PC does not start, the panel of a web page says which one that was and asks for another right
  there, in which the page opens then. An agent is told its name too. Ovis changes to no other browser by itself, as your
  sign-ins are not there. Where it has no sandbox that it can use on a Linux PC, Ovis's log names the setting for that
  again: it only said that the browser had ended.
- On a Linux PC that has Chromium as a Snap, web pages open in another browser where one is installed. The Snap may not
  write where Ovis keeps its sign-ins, so pages did not open in it.
