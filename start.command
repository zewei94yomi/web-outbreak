#!/bin/bash
cd "$(dirname "$0")" || exit 1
export PATH="/usr/bin:/bin:/usr/sbin:/sbin:/opt/homebrew/bin:/usr/local/bin:$HOME/.volta/bin:$HOME/.local/bin:$PATH"
for bin in "$(command -v node || true)" "$HOME"/.nvm/versions/node/*/bin/node "$HOME"/.local/share/fnm/node-versions/*/installation/bin/node "$HOME"/.asdf/installs/nodejs/*/bin/node /opt/homebrew/opt/node@*/bin/node /usr/local/opt/node@*/bin/node; do
  if [ -x "$bin" ] && "$bin" -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 18 ? 0 : 1)' >/dev/null 2>&1; then
    "$bin" server.js --open || { printf '按回车键关闭窗口。'; read -r reply; exit 1; }
    exit 0
  fi
done
printf '请先从 https://nodejs.org/ 安装 Node.js LTS，再重新运行。\n按回车键关闭窗口。'
read -r reply
