/**
 * Capacitor configuration for wrapping Qari Studio into a native Android APK / AAB.
 * See ANDROID_APK_GUIDE.md for the quick step-by-step build instructions.
 */
const config = {
  appId: 'com.qaristudio.app',
  appName: 'Qari Studio',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
  android: {
    allowMixedContent: false,
    backgroundColor: '#080D18',
  },
};

export default config;
