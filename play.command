#!/bin/zsh -il
cd "$(dirname "$0")"
[ -d node_modules ] || npm install
npm run dev -- --open
