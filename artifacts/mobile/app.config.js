// app.json ustiga: server manzili va Firebase fayliga bog'liq sozlamalar
const fs = require("fs");
const path = require("path");

module.exports = ({ config }) => {
  // Firebase'dan olinadi (Project settings → Your apps → google-services.json). Fayl bo'lmasa, ilova xabarlarsiz ishlaydi
  const push = fs.existsSync(path.join(__dirname, "google-services.json"));
  // Android http manzilga ulanishni taqiqlaydi: faqat server https bo'lmaganda (do'kon ichidagi kompyuter) ruxsat beriladi
  const http = (process.env.EXPO_PUBLIC_API_URL ?? "").startsWith("http://");
  return {
    ...config,
    android: { ...config.android, ...(push ? { googleServicesFile: "./google-services.json" } : {}) },
    plugins: [...config.plugins, ["expo-build-properties", { android: { usesCleartextTraffic: http } }]],
    extra: { ...config.extra, push },
  };
};
