#!/bin/sh
# Once a day: copy both databases and all uploaded files, keep two weeks, and drop positions older than the limit.
set -u
export PGHOST=tracetruck-db PGUSER="$DB_USERNAME" PGPASSWORD="$DB_PASSWORD"
while true; do
  day=$(date +%Y-%m-%d); ok=1
  for name in tracetruck tracetruck_engine; do
    pg_dump -Fc -d "$name" -f "/backups/$name-$day.part" && mv "/backups/$name-$day.part" "/backups/$name-$day.dump" || ok=0
  done
  tar -czf "/backups/files-$day.part" -C /files . && mv "/backups/files-$day.part" "/backups/files-$day.tar.gz" || ok=0
  if [ "$ok" = 1 ]; then
    echo "$day backup done"; date +%s > /backups/last-success
    find /backups -type f \( -name '*.dump' -o -name '*.tar.gz' \) -mtime +14 -delete
  else
    echo "$day BACKUP FAILED"
  fi
  if [ "${POSITION_RETENTION_DAYS:-0}" -gt 0 ]; then
    psql -d tracetruck_engine -qc "delete from tc_positions where fixtime < now() - interval '${POSITION_RETENTION_DAYS} days' and id not in (select positionid from tc_devices where positionid is not null); delete from tc_events where eventtime < now() - interval '${POSITION_RETENTION_DAYS} days'"
  fi
  sleep 86400
done
