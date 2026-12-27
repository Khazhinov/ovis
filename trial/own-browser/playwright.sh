#!/usr/bin/env bash
# Puts playwright-core 1.66.1 in the place of the one that is installed, and names the two files plainly that it reads by a
# path of its own making, which no compiler can follow
set -euo pipefail
work=$(mktemp -d)
curl -fsSL https://registry.npmjs.org/playwright-core/-/playwright-core-1.66.1.tgz -o "$work/it.tgz"
want=$(curl -fsSL https://registry.npmjs.org/playwright-core/1.66.1 | sed -n 's/.*"integrity":"sha512-\([^"]*\)".*/\1/p')
[ "$(openssl dgst -sha512 -binary "$work/it.tgz" | openssl base64 -A)" = "$want" ]
mkdir "$work/new" && tar -xzf "$work/it.tgz" -C "$work/new" --strip-components 1
rm -rf node_modules/playwright-core && cp -r "$work/new" node_modules/playwright-core
file=node_modules/playwright-core/lib/coreBundle.js
sed -i -e 's|packageJSON = require(import_path8.default.join(packageRoot, "package.json"));|packageJSON = require("../package.json");|' -e 's|registry = new Registry(require(import_path19.default.join(packageRoot, "browsers.json")));|registry = new Registry(require("../browsers.json"));|' "$file"
[ "$(grep -c 'packageJSON = require("../package.json");\|new Registry(require("../browsers.json"));' "$file")" = 2 ]
