#!/bin/zsh -il
set -e
cd "${0:A:h}"
function start_theme_preview {
  local folder=$1 port=$2 pid
  pid=$(lsof -tiTCP:$port -sTCP:LISTEN | head -1)
  if [[ -n $pid ]]; then
    [[ "$(lsof -a -p $pid -d cwd -Fn | sed -n 's/^n//p')" == "$folder" ]] || { echo "Port $port already in use"; exit 1; }
  else
    (cd "$folder" && { [[ -d node_modules ]] || npm ci; } && exec npm run dev -- --port "$port" --strictPort) &
  fi
}
start_theme_preview "$PWD" 5173
start_theme_preview "$HOME/Documents/ChatGPT/HESINATION/liquid-chrome" 5174
for port in 5173 5174; do
  curl -fs --retry 60 --retry-connrefused --retry-delay 1 "http://127.0.0.1:$port/" -o /dev/null
done
open http://127.0.0.1:5173/compare.html
wait
