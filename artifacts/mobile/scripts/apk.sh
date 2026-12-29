#!/usr/bin/env bash
# APK yig'ish: scripts/apk.sh            -> server manzili .env dan
#              EXPO_PUBLIC_API_URL=https://resca.uz scripts/apk.sh
# Imzo kaliti gitga tushmaydigan papkada: ../../.local/apk, nusxasi ~/resca-backups/apk-kalit.
# Kalit yo'qolsa, telefonlardagi ilovani yangilab bo'lmaydi (o'chirib, qayta o'rnatish kerak bo'ladi).
set -euo pipefail
cd "$(dirname "$0")/.."
KEYS="$(cd ../.. && pwd)/.local/apk"
ARCHS="${ARCHS:-arm64-v8a,armeabi-v7a}"
OUT="${OUT:-$KEYS/resca.apk}"
umask 077
mkdir -p "$KEYS"
if [ ! -f "$KEYS/resca.jks" ]; then
  head -c 24 /dev/urandom | base64 | tr -d '/+=\n' > "$KEYS/parol.txt"
  keytool -genkeypair -keystore "$KEYS/resca.jks" -storepass:file "$KEYS/parol.txt" -alias resca \
    -keyalg RSA -keysize 2048 -validity 10950 -dname "CN=resca.uz" 2>/dev/null
  mkdir -p ~/resca-backups/apk-kalit
  cp "$KEYS/resca.jks" "$KEYS/parol.txt" ~/resca-backups/apk-kalit/
fi
export ANDROID_HOME="${ANDROID_HOME:-$HOME/Android/Sdk}" NODE_ENV=production
if [ -z "${EXPO_PUBLIC_API_URL:-}" ]; then set -a; . ./.env; set +a; fi
echo "Server: $EXPO_PUBLIC_API_URL"
npx expo prebuild --platform android --clean --no-install
APK=android/app/build/outputs/apk/release/app-release.apk
rm -f "$APK"
LOG="$(mktemp)"; trap 'rm -f "$LOG"' EXIT
build() {
  android/gradlew -p android --no-daemon --console=plain :app:assembleRelease "-PreactNativeArchitectures=$ARCHS" 2>&1 | tee "$LOG"
}
# Kutubxonalar yuklanayotganda internet uzilib qolsa, qolgan joyidan davom etadi. Boshqa xatoda to'xtaydi
for try in 1 2 3 4 5 6 7 8; do
  build && break
  if [ "$try" = 8 ] || ! grep -qE "name resolution|timed out|Connection reset|Network is unreachable|Could not (GET|HEAD)" "$LOG"; then exit 1; fi
  echo "Internet uzildi, qayta urinish: $try"; sleep 10
done
# Gradle sinov kaliti bilan imzolaydi: o'z kalitimiz bilan qayta imzolanadi
SIGNER="$(ls -d "$ANDROID_HOME"/build-tools/* | tail -1)/apksigner"
"$SIGNER" sign --ks "$KEYS/resca.jks" --ks-key-alias resca --ks-pass "file:$KEYS/parol.txt" --out "$OUT" "$APK"
rm -f "$OUT.idsig"; chmod 644 "$OUT"
"$SIGNER" verify --print-certs "$OUT" | grep "CN=resca.uz"
ls -lh "$OUT"
