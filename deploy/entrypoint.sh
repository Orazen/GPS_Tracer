#!/bin/sh
# One image, four jobs: "prepare" runs once per deploy, "web" serves people, "worker" sets up the engine and runs the demo, "backup" copies everything once a day.
set -eu
cd /app

# Secrets are made on the first start and stay in their own volume, so nobody has to invent or copy them.
if [ ! -s /secrets/tracetruck.env ]; then
  if [ "$1" != prepare ]; then echo "Secrets are missing. The prepare step has to run first." >&2; exit 1; fi
  umask 077
  {
    echo "APP_KEY=base64:$(head -c 32 /dev/urandom | base64 | tr -d '\n')"
    for name in ENGINE_PASSWORD ENGINE_TOKEN ENGINE_HOOK_SECRET; do
      echo "$name=$(head -c 30 /dev/urandom | base64 | tr -d '+/=\n')"
    done
  } > /secrets/tracetruck.env.new
  mv /secrets/tracetruck.env.new /secrets/tracetruck.env
fi
set -a; . /secrets/tracetruck.env; set +a

case "$1" in
  prepare)
    php artisan server:prepare --through="$POSTGRES_DB" --engine-database=tracetruck_engine
    php artisan migrate --force
    php artisan engine:configure --output=/engine-config/tracetruck.xml
    ;;
  web)
    php artisan config:cache; php artisan route:cache
    exec frankenphp run --config /etc/tracetruck/Caddyfile
    ;;
  worker)
    php artisan config:cache
    php artisan engine:setup --wait=300
    php artisan platform:admin
    if [ "${DEMO_TOOLS:-false}" = true ]; then
      php artisan demo:seed
      exec php artisan demo:drive
    fi
    exec sleep infinity
    ;;
  backup) exec tracetruck-backup ;;
  *) exec "$@" ;;
esac
