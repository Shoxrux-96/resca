// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*'],
  },
  { files: ['app.config.js'], languageOptions: { globals: { __dirname: 'readonly' } } },
  // O'zbekcha matnda apostrof ko'p, telefonda uni almashtirish shart emas
  { rules: { 'react/no-unescaped-entities': 'off' } },
]);
