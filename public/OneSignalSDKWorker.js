// Unified root Service Worker for Daybook:
// 1. OneSignal v16 Web Push (scope: '/')
// 2. Workbox offline precaching & font caching (/sw-pwa.js)
try {
  importScripts("https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.sw.js");
} catch (err) {
  console.warn("[Alerts] OneSignal SW import skipped (offline or blocked):", err);
}

try {
  importScripts("/sw-pwa.js");
} catch (err) {
  console.warn("[Alerts] Offline PWA worker import skipped:", err);
}
