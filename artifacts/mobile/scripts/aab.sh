#!/usr/bin/env bash
# Google Play uchun AAB: scripts/aab.sh        -> server https://resca.uz
# Play'ga har safar yangi raqam kerak: oldin app.json dagi android.versionCode ni bittaga oshiring.
# Imzo (yuklash) kaliti scripts/apk.sh dagi bilan bitta: ../../.local/apk, nusxasi ~/resca-backups/apk-kalit.
set -euo pipefail
cd "$(dirname "$0")/.."
KEYS="$(cd ../.. && pwd)/.local/apk"
OUT="${OUT:-$KEYS/resca.aab}"
umask 077
[ -f "$KEYS/resca.jks" ] && [ -f "$KEYS/parol.txt" ] || { echo "Imzo kaliti yo'q: $KEYS (nusxasi ~/resca-backups/apk-kalit)"; exit 1; }
# .env dagi manzil do'kon ichidagi sinov serveri bo'lishi mumkin: do'konga faqat https manzil bilan chiqadi
export EXPO_PUBLIC_API_URL="${EXPO_PUBLIC_API_URL:-https://resca.uz}"
case "$EXPO_PUBLIC_API_URL" in https://*) ;; *) echo "Play uchun https manzil kerak: $EXPO_PUBLIC_API_URL"; exit 1;; esac
export ANDROID_HOME="${ANDROID_HOME:-$HOME/Android/Sdk}" NODE_ENV=production
echo "Server: $EXPO_PUBLIC_API_URL"
npx expo prebuild --platform android --clean --no-install
AAB=android/app/build/outputs/bundle/release/app-release.aab
rm -f "$AAB"
android/gradlew -p android --no-daemon --console=plain :app:bundleRelease "-PreactNativeArchitectures=${ARCHS:-arm64-v8a,armeabi-v7a}"
# Gradle sinov kaliti bilan imzolaydi, Play uni qabul qilmaydi: o'sha imzo olib tashlanib, o'z kalitimiz qo'yiladi
zip -q -d "$AAB" 'META-INF/MANIFEST.MF' 'META-INF/*.SF' 'META-INF/*.RSA'
jarsigner -keystore "$KEYS/resca.jks" -storepass:file "$KEYS/parol.txt" -sigalg SHA256withRSA -digestalg SHA-256 "$AAB" resca >/dev/null
jarsigner -verify "$AAB" | grep -q "jar verified" && keytool -printcert -jarfile "$AAB" | grep -q "CN=resca.uz" || { echo "AAB resca kaliti bilan imzolanmadi"; exit 1; }
cp "$AAB" "$OUT"; chmod 644 "$OUT"
ls -lh "$OUT"
