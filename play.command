#!/bin/zsh -il
cd "$(dirname "$0")"

pid=$(lsof -tiTCP:5173 -sTCP:LISTEN | head -1)
if [[ -n $pid && "$(lsof -a -p $pid -d cwd -Fn | sed -n 's/^n//p')" == "$(pwd -P)" ]]; then
  open http://127.0.0.1:5173/
  exit
fi

[ -d node_modules ] || npm install
npm run dev -- --open
