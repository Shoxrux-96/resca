#!/usr/bin/env bash
# Bazaning kunlik nusxasi. Har kuni systemd taymeri ishga tushiradi (resca-backup.timer).
# Tiklash: pg_restore --clean --if-exists -h localhost -p 5434 -U restouser -d restocrm <fayl>
set -euo pipefail
umask 077

dir="${BACKUP_DIR:-$HOME/resca-backups}/kunlik"
keep_days="${KEEP_DAYS:-30}"
export PGPASSWORD="${PGPASSWORD:-restopass}"
db=(-h "${PGHOST:-localhost}" -p "${PGPORT:-5434}" -U "${PGUSER:-restouser}")

mkdir -p "$dir"
file="$dir/restocrm-$(date +%Y%m%d-%H%M%S).dump"
trap 'rm -f "$file.part"' EXIT

# Baza endigina yoqilayotgan bo'lishi mumkin
for _ in $(seq 30); do pg_isready -q "${db[@]}" && break; sleep 10; done

pg_dump "${db[@]}" -Fc -f "$file.part" "${PGDATABASE:-restocrm}"
# Oxirigacha o'qib ko'riladi: chala yoki buzilgan nusxa saqlanmaydi
pg_restore -f /dev/null "$file.part"
mv "$file.part" "$file"

# Eskilari faqat yangi nusxa muvaffaqiyatli olingandan keyin o'chiriladi
find "$dir" -maxdepth 1 -name 'restocrm-????????-??????.dump' -mtime +"$keep_days" -delete
echo "Nusxa tayyor: $file ($(du -h "$file" | cut -f1))"
