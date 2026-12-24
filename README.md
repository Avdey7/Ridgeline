# Ridgeline for Android

Sleep debt and energy tracker with automatic sleep detection.

- **Phone:** Google Sleep API (Play services, Android 10+), from movement and light.
- **Watch or health app:** Health Connect, read-only sleep access (Android 14+).
- **Priority:** what you type or delete, then watch, then phone.
- **Check-up:** five questions at first launch set the body clock, targets and starting estimate. They ask for the same sleep times as the ultra-short Munich ChronoType Questionnaire, in our own words.
- **Reminders:** optional, for winding down and the last coffee.
- **Privacy:** no internet permission. Data stays in the app's private storage. Use Me > Save a backup before uninstalling.

## Build

Every push to `main` builds the APK and attaches it to a release.

Builds are signed with a key held in the Actions secrets `RIDGELINE_KEYSTORE_B64` and `RIDGELINE_STORE_PASSWORD`, so each one installs over the last and keeps the saved nights. The build stops if the signature does not match. A fork needs its own key, with the alias `ridgeline`, and its own fingerprint in the workflow. Never commit the keystore.
