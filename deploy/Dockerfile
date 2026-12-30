# The web app, built once and served by the API.
FROM node:22-alpine AS web
WORKDIR /src/web
COPY web/package.json web/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY web ./
RUN npm run build

FROM composer:2 AS vendor
WORKDIR /src
COPY api/composer.json api/composer.lock ./
RUN composer install --no-dev --no-scripts --no-autoloader --prefer-dist --no-interaction --ignore-platform-reqs
COPY api ./
RUN composer dump-autoload --optimize --no-dev --no-scripts

FROM dunglas/frankenphp:1.14.3-php8.4-alpine
RUN install-php-extensions pdo_pgsql gd intl opcache pcntl
RUN apk add --no-cache postgresql17-client tzdata
COPY deploy/php.ini /usr/local/etc/php/conf.d/tracetruck.ini
COPY deploy/Caddyfile /etc/tracetruck/Caddyfile
COPY deploy/entrypoint.sh /usr/local/bin/tracetruck
COPY deploy/backup.sh /usr/local/bin/tracetruck-backup
# The same on every server. What differs is in docker-compose.yml.
ENV APP_NAME=TraceTruck APP_ENV=production APP_DEBUG=false BEHIND_PROXY=true \
    LOG_CHANNEL=stderr LOG_LEVEL=warning \
    DB_CONNECTION=pgsql DB_HOST=tracetruck-db DB_DATABASE=tracetruck \
    SESSION_DRIVER=database SESSION_LIFETIME=720 SESSION_SECURE_COOKIE=true CACHE_STORE=database QUEUE_CONNECTION=sync FILESYSTEM_DISK=local \
    MAIL_FROM_NAME=TraceTruck \
    ENGINE_URL=http://tracetruck-engine:8082 ENGINE_TRACKER_HOST=tracetruck-engine ENGINE_LOG=/engine-logs/tracker-server.log \
    ENGINE_DB_URL=jdbc:postgresql://tracetruck-db:5432/tracetruck_engine ENGINE_HOOK_URL=http://dashboard:8083/hooks/engine
WORKDIR /app
COPY --from=vendor /src ./
COPY --from=web /src/api/public/app ./public/app
RUN chmod +x /usr/local/bin/tracetruck /usr/local/bin/tracetruck-backup \
 && mkdir -p storage/app/private storage/framework/cache/data storage/framework/sessions storage/framework/views storage/logs bootstrap/cache /secrets /engine-config /backups \
 && php artisan package:discover --ansi \
 && adduser -D -u 1000 tracetruck \
 && chown -R tracetruck:tracetruck storage bootstrap/cache /secrets /engine-config /backups /data /config
USER tracetruck
EXPOSE 8083
ENTRYPOINT ["tracetruck"]
CMD ["web"]
