/**
 * Hides the time bar and the navigation buttons while Streamy opens.
 * - First splash (Android's own): fullscreen theme, bars coloured like the splash.
 * - Second splash (the animated one): the app shows the bars again when it ends
 *   (components/LaunchSplash.tsx).
 */
const fs = require('fs');
const path = require('path');
const { withFinalizedMod, withMainActivity } = require('expo/config-plugins');

const SPLASH_BG = '#090a1d';

// Runs last, after expo-splash-screen has written its theme, so it isn't overwritten.
const withSplashTheme = (config) => withFinalizedMod(config, ['android', (cfg) => {
  const file = path.join(cfg.modRequest.platformProjectRoot, 'app/src/main/res/values/styles.xml');
  let xml = fs.readFileSync(file, 'utf8');
  const open = '<style name="Theme.App.SplashScreen" parent="Theme.SplashScreen">';
  if (xml.includes(open) && !xml.includes('funtok-splash')) {
    xml = xml.replace(open, `${open}
    <!-- funtok-splash: no time bar while opening -->
    <item name="android:windowFullscreen">true</item>
    <item name="android:statusBarColor">${SPLASH_BG}</item>
    <item name="android:navigationBarColor">${SPLASH_BG}</item>`);
    fs.writeFileSync(file, xml);
  }
  return cfg;
}]);

const MARK = '// funtok: hide system bars during splash';
const withHiddenBarsOnStart = (config) => withMainActivity(config, (cfg) => {
  let src = cfg.modResults.contents;
  if (src.includes(MARK)) return cfg;
  const code = `
    ${MARK}
    if (savedInstanceState == null) {
      window.addFlags(android.view.WindowManager.LayoutParams.FLAG_FULLSCREEN)
      androidx.core.view.WindowInsetsControllerCompat(window, window.decorView).let {
        it.systemBarsBehavior = androidx.core.view.WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        it.hide(androidx.core.view.WindowInsetsCompat.Type.navigationBars())
      }
    }`;
  if (!src.includes('super.onCreate(null)')) throw new Error('withFullscreenSplash: MainActivity onCreate not found');
  src = src.replace('super.onCreate(null)', `super.onCreate(null)${code}`);
  cfg.modResults.contents = src;
  return cfg;
});

module.exports = (config) => withHiddenBarsOnStart(withSplashTheme(config));
