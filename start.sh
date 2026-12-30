#!/usr/bin/env bash
# Starts TraceTruck on this computer. Ctrl+C stops everything.
#   ./start.sh         only this computer can connect
#   ./start.sh --lan   phones and trackers on the same Wi-Fi can connect too
#   ./start.sh --no-demo   without the simulated fleet
set -euo pipefail
cd "$(dirname "$0")"
ROOT=$PWD
PORT=8010
LAN=false; DEMO=true
for arg in "$@"; do
  case $arg in
    --lan) LAN=true ;;
    --no-demo) DEMO=false ;;
    *) echo "Unknown option: $arg"; exit 1 ;;
  esac
done
TRACCAR_VERSION=6.18.1
TRACCAR_SHA=bfd6f627791c44a2395379e1e0f3c2d1bc192d58ac17f23c00a897b7349bee4a

for tool in php composer node npm java curl; do
  command -v "$tool" >/dev/null || { echo "Please install $tool first."; exit 1; }
done
for p in $PORT 8082; do
  if lsof -nP -iTCP:$p -sTCP:LISTEN >/dev/null 2>&1; then echo "Port $p is already in use. Is TraceTruck already running?"; exit 1; fi
done

if [ ! -f engine/traccar/tracker-server.jar ]; then
  echo "Downloading the GPS engine (Traccar $TRACCAR_VERSION, 180 MB)…"
  zip=$(mktemp -t traccar)
  curl -fL -o "$zip" "https://github.com/traccar/traccar/releases/download/v$TRACCAR_VERSION/traccar-other-$TRACCAR_VERSION.zip"
  echo "$TRACCAR_SHA  $zip" | shasum -a 256 -c -
  mkdir -p engine/traccar && unzip -q "$zip" -d engine/traccar
fi
[ -d api/vendor ] || (cd api && composer install --no-interaction --quiet)
[ -f api/.env ] || (cp api/.env.example api/.env && cd api && php artisan key:generate --quiet)
[ -d web/node_modules ] || (cd web && npm ci --silent)
if [ ! -f api/public/app/index.html ] || [ -n "$(find web/src web/index.html -newer api/public/app/index.html -print -quit)" ]; then
  echo "Building the web app…"; (cd web && npm run build --silent)
fi

BIND=127.0.0.1
if $LAN; then
  BIND=0.0.0.0
  IP=$(ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null || hostname -I 2>/dev/null | awk '{print $1}')
  export TRACKER_PUBLIC_HOST=${TRACKER_PUBLIC_HOST:-$IP}
fi

PIDS=()
stop() { trap - EXIT INT TERM; echo; echo "Stopping…"; for pid in "${PIDS[@]:-}"; do [ -n "$pid" ] || continue; pkill -P "$pid" 2>/dev/null || true; kill "$pid" 2>/dev/null || true; done; wait 2>/dev/null || true; }
trap stop EXIT INT TERM

cd "$ROOT/api"
touch database/database.sqlite
php artisan migrate --force --quiet
if $LAN; then php artisan engine:configure --lan; else php artisan engine:configure; fi

# The web server comes up first, because the engine starts pushing positions to it at once.
(cd public && PHP_CLI_SERVER_WORKERS=6 exec php -d variables_order=EGPCS -S $BIND:$PORT ../vendor/laravel/framework/src/Illuminate/Foundation/resources/server.php >../storage/logs/web.log 2>&1) & PIDS+=($!)
(cd "$ROOT/engine/traccar" && exec java -Xmx512m -jar tracker-server.jar conf/tracetruck.xml >logs/console.log 2>&1) & PIDS+=($!)
php artisan engine:setup
if $DEMO; then
  php artisan demo:seed
  php artisan demo:drive >storage/logs/demo.log 2>&1 & PIDS+=($!)
fi

echo
echo "TraceTruck is running:  http://localhost:$PORT"
$LAN && echo "On your Wi-Fi:          http://$IP:$PORT  (trackers connect to $IP)"
$DEMO && echo "The first run fills in 24 hours of demo trips, which takes about three minutes. Vehicles look parked until then."
echo "Press Ctrl+C to stop."
if [ -z "${NO_OPEN:-}" ] && command -v open >/dev/null; then open "http://localhost:$PORT"; fi
wait
