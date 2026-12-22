# Qari Studio — Android APK Banane Ka Aasan Tareeka

Qari Studio ab **100% PWA & Android APK-ready** hai (proper `manifest.webmanifest`, service worker, `192×192`, `512×512`, `maskable` icons, aur `capacitor.config.ts` ke saath).

## Option 1: Sabse Aasan — Bina Coding APK (PWABuilder)
1. Is app ko **Publish** karein aur live `https://...` URL copy karein.
2. Browser mein **https://www.pwabuilder.com** kholein.
3. Apna live app URL paste karein aur **Start** dabayein.
4. **Package for Stores → Android** select karein (Google Play / direct `.apk` dono options milenge).
5. **Generate Package** dabakar ready-made **signed `.apk` / `.aab`** download karein.

## Option 2: Native Android Studio APK (Capacitor)
Apne computer par project folder open karke ye commands chalayein:

```bash
npm install
npm run build
npm install @capacitor/core @capacitor/cli @capacitor/android
npx cap add android
npx cap sync android
npx cap open android
```

Android Studio khulne ke baad:
- **Build → Build Bundle(s) / APK(s) → Build APK(s)** par click karein.
- Tayyar APK `android/app/build/outputs/apk/debug/app-debug.apk` mein milegi.
- Microphone permission ke liye `android/app/src/main/AndroidManifest.xml` mein ye line add karein:
  ```xml
  <uses-permission android:name="android.permission.RECORD_AUDIO" />
  ```

## Google AdSense Setup
App ke environment variables (`.env`) mein apni values daalein:
```
VITE_ADSENSE_CLIENT_ID="ca-pub-XXXXXXXXXXXXXXXX"
VITE_ADSENSE_SLOT_HOME="1234567890"
VITE_ADSENSE_SLOT_RECORDER="1234567891"
VITE_ADSENSE_SLOT_EDITOR="1234567892"
```
