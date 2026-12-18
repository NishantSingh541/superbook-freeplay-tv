const branding = require("./branding.json");

// The EAS project this fork was copied from (ChurchApps). OTA must never point at it:
// anything ChurchApps publishes there would replace our JS on every TV.
const CHURCHAPPS_EAS_PROJECT_ID = "b6cd99e1-8cc2-4fd6-b4e7-81d8a6f62507";
const otaEnabled = branding.eas.otaEnabled === true;
if (otaEnabled && (branding.eas.projectId === CHURCHAPPS_EAS_PROJECT_ID || branding.owner === "churchapps")) {
  throw new Error(
    "[app.config] eas.otaEnabled is true but branding.json still has ChurchApps' EAS owner/projectId. " +
    "Run `eas init` under the CBN/Superbook Expo account and update branding.json first."
  );
}

const isTvBuild =
  process.env.EXPO_TV === "1" || process.env.EXPO_TV === "true";

const getTvSafePlugins = (plugins) =>
  plugins.map((plugin) => {
    if (!Array.isArray(plugin) || plugin[0] !== "expo-build-properties") {
      return plugin;
    }

    const options = { ...(plugin[1] || {}) };
    const iosOptions = { ...(options.ios || {}) };

    // `useFrameworks: "static"` causes RNFirebase non-modular-header failures on tvOS.
    delete iosOptions.useFrameworks;
    const existingExtraPods = Array.isArray(iosOptions.extraPods) ? iosOptions.extraPods : [];
    const hasGoogleUtilitiesModularHeaders = existingExtraPods.some(
      (pod) => pod?.name === "GoogleUtilities"
    );

    // FirebaseCoreInternal is a Swift pod and requires GoogleUtilities to be modular.
    if (!hasGoogleUtilitiesModularHeaders) {
      existingExtraPods.push({ name: "GoogleUtilities", modular_headers: true });
    }

    iosOptions.extraPods = existingExtraPods;

    if (Object.keys(iosOptions).length > 0) {
      options.ios = iosOptions;
    } else {
      delete options.ios;
    }

    return [plugin[0], options];
  });

const buildPlugins = () => [
  [
    "@react-native-tvos/config-tv",
    {
      androidTVRequired: true,
      androidTVBanner: "./assets/images/tv_banner.png",
      androidTVIcon: "./assets/images/tv_icon.png",
      appleTVImages: {
        icon: "./assets/images/icon-1280x768.png",
        iconSmall: "./assets/images/icon-400x240.png",
        iconSmall2x: "./assets/images/icon-800x480.png",
        topShelf: "./assets/images/icon-1920x720.png",
        topShelf2x: "./assets/images/icon-3840x1440.png",
        topShelfWide: "./assets/images/icon-2320x720.png",
        topShelfWide2x: "./assets/images/icon-4640x1440.png"
      }
    }
  ],
  [
    "@sentry/react-native/expo",
    {
      url: "https://sentry.io/",
      project: branding.sentry.project,
      organization: branding.sentry.organization
    }
  ],
  "@react-native-firebase/app",
  [
    "expo-build-properties",
    {
      ios: { useFrameworks: "static" },
      android: {
        // Remove unused code and resources from release builds (smaller TV download).
        enableMinifyInReleaseBuilds: true,
        enableShrinkResourcesInReleaseBuilds: true
      }
    }
  ],
  "./plugins/withSoundAssets",
  "./plugins/withTVManifestFixes",
  "./plugins/withCbnNetworkSecurityConfig",
  "./plugins/withReleaseSigning"
];

module.exports = () => {
  const plugins = buildPlugins();

  const expo = {
    name: branding.appName,
    slug: branding.slug,
    version: branding.version,
    orientation: "default",
    icon: "./assets/images/icon.png",
    scheme: branding.scheme,
    userInterfaceStyle: "automatic",
    newArchEnabled: true,
    plugins: isTvBuild ? getTvSafePlugins(plugins) : plugins,
    android: {
      blockedPermissions: [
        // Kids' app (COPPA / Google Play Families): never request the advertising ID.
        "com.google.android.gms.permission.AD_ID",
        "android.permission.ACCESS_ADSERVICES_AD_ID",
        "android.permission.ACCESS_ADSERVICES_ATTRIBUTION",
        "android.permission.ACCESS_ADSERVICES_TOPICS"
      ],
            package: branding.android.package,
      googleServicesFile: "./google-services.json",
      versionCode: branding.android.versionCode,
      permissions: [
        "android.permission.INTERNET",
        "android.permission.READ_EXTERNAL_STORAGE",
        "android.permission.WRITE_EXTERNAL_STORAGE"
      ],
      edgeToEdgeEnabled: true,
      splash: {
        image: "./assets/images/splash.png",
        resizeMode: "contain",
        backgroundColor: "#000000"
      },
      intentFilters: [
        {
          action: "VIEW",
          autoVerify: false,
          data: [
            {
              scheme: branding.scheme,
              host: "provider",
              pathPrefix: "/callback"
            }
          ],
          category: ["BROWSABLE", "DEFAULT"]
        }
      ]
    },
    ios: {
      bundleIdentifier: branding.ios.bundleIdentifier,
      buildNumber: branding.ios.buildNumber,
      googleServicesFile: "./GoogleService-Info.plist",
      splash: {
        image: "./assets/images/splash.png",
        resizeMode: "contain",
        backgroundColor: "#000000"
      },
      infoPlist: {
        ITSAppUsesNonExemptEncryption: false
      }
    },
    extra: {
      eas: { projectId: branding.eas.projectId },
      branding
    },
    // OTA updates only reach builds with the same runtime version. "appVersion" ties it
    // to branding.json "version": bump the version whenever native code or a native
    // dependency changes, then ship a new .aab instead of an OTA update.
    runtimeVersion: { policy: "appVersion" },
    updates: {
      // Disabled for release builds: this fork shares ChurchApps' original
      // EAS projectId/updatesUrl, so any update THEY publish would silently
      // overwrite all local customizations at every app launch, with zero
      // warning. Re-enable fully only after pointing branding.eas.updatesUrl
      // at our own EAS project.
      //
      // IMPORTANT: `enabled: false` also blocks Metro/dev-client bundle
      // loading at the native level (expo-updates intercepts bundle loading
      // regardless of BuildConfig.DEBUG), so it must stay `true` for local
      // development builds or the app will always load a stale embedded
      // bundle and never reach Metro. Safe either way during dev: no OTA
      // update can be pushed unless someone runs `eas update` against this
      // project, which we don't do.
      url: branding.eas.updatesUrl,
      //
      // OTA for release builds: set branding.json eas.otaEnabled = true (only possible
      // once eas.projectId/owner are CBN's; see the check at the top of this file).
      enabled: process.env.EXPO_PUBLIC_DEV_CLIENT === "1" || otaEnabled,
      // App.tsx checks once per launch and applies the update on the next launch,
      // so start-up is never held up waiting for the network.
      checkAutomatically: "NEVER",
      fallbackToCacheTimeout: 0,
      requestHeaders: {
        "expo-channel-name": "production"
      }
    },
    owner: branding.owner
  };

  return { expo };
};
