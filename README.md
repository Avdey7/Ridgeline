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

Without a signing key, each build uses a throwaway key and cannot update an earlier install. To sign with your own key, add the Actions secrets `RIDGELINE_KEYSTORE_B64` (base64 of a keystore whose alias is `ridgeline`) and `RIDGELINE_STORE_PASSWORD`. Never commit the keystore.
