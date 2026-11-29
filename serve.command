#!/bin/zsh
cd "$(dirname "$0")" || exit 1
PORT=8080
IP=$(ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null || echo "127.0.0.1")
echo ""
echo "轻燃 · 本地服务"
echo "电脑访问: http://127.0.0.1:${PORT}"
echo "手机访问: http://${IP}:${PORT}   (需同一个 Wi-Fi)"
echo ""
echo "按 Ctrl+C 停止。"
echo ""
python3 -m http.server "${PORT}" --bind 0.0.0.0
