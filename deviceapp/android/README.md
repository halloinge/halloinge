# AvatarMediKi Android shell

The Android shell presents the hosted device app in a hardened, full-screen
WebView. It deliberately does not bundle a second Express server: authentication,
pairing, APIs, `/realtime`, and `/calls` stay on the configured HTTPS origin.

The app targets Android 8.0 (API 26) and newer and is intended for landscape
tablets. It supports:

- camera and microphone permission requests for video calls and voice features;
- WebSocket and WebRTC traffic on the existing app origin;
- file selection, external HTTPS/tel/mail links, and full-screen media;
- a native, app-local screen brightness bridge;
- an offline screen with a large retry action;
- persistent WebView cookies and storage for device pairing.

Android keeps Wi-Fi selection and Bluetooth audio routing in system settings.
WhatsApp Web is not embedded in this Android shell; use the installed WhatsApp
app on the device. The Electron-specific host controls remain unchanged.

## Local build and installation

Use JDK 17 or newer and an Android SDK containing API and Build Tools 35:

```bash
cd deviceapp/android
./gradlew lintDebug assembleDebug
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

The default application URL is `https://omat.wirewire.de/`. Override it for a
different HTTPS deployment at build time:

```bash
./gradlew assembleDebug -PappUrl=https://device.example.org/
```

HTTP origins are rejected because camera, microphone, authentication cookies,
and device credentials require a secure context.

## Signed release

Release APKs must use a long-lived signing key. Keep the keystore outside the
repository and export all four values before building:

```bash
export ANDROID_KEYSTORE_FILE=/absolute/path/to/avatarmediki-release.jks
export ANDROID_KEYSTORE_PASSWORD='...'
export ANDROID_KEY_ALIAS='avatarmediki'
export ANDROID_KEY_PASSWORD='...'
./gradlew lintRelease assembleRelease
```

Without these variables, Gradle can create an unsigned release artifact for
diagnostics, but it is not suitable for distribution. Increment
`avatarmedikiVersionCode` for every Android release and keep
`avatarmedikiVersionName` aligned with `electron/package.json` when publishing
the shared `desktop-v*` GitHub release.

The release workflow expects the same four GitHub secrets, with the keystore
stored as base64 in `ANDROID_KEYSTORE_BASE64`. It verifies the signature and
publishes `AvatarMediKi-android.apk` beside the macOS, Windows, and Linux files.
