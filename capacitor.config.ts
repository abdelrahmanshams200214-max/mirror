import type { CapacitorConfig } from '@capacitor/cli';
import { KeyboardResize } from '@capacitor/keyboard';
import { Style } from '@capacitor/status-bar';

const config: CapacitorConfig = {
  appId: 'com.mirror.app',
  appName: 'مرآة',
  webDir: 'out',
  server: {
    androidScheme: 'https',
    hostname: 'localhost',
  },
  plugins: {
    SplashScreen: {
      backgroundColor: '#080c10',
      launchAutoHide: true,
      launchShowDuration: 400,
      showSpinner: false,
    },
    Keyboard: {
      resize: KeyboardResize.Body,
      resizeOnFullScreen: true,
    },
    StatusBar: {
      overlaysWebView: false,
      style: Style.Dark,
      backgroundColor: '#080c10',
    },
    EdgeToEdge: {
      backgroundColor: '#080c10',
    },
    CapacitorUpdater: {
      autoUpdate: false,
      resetWhenUpdate: false,
      statsUrl: '',
    },
  },
};

export default config;
