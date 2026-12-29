#!/bin/bash
cd "$(dirname "$0")" || exit 1
export PORT=8081
exec /bin/bash ./start.command
