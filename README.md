# Ridgeline for Android

Sleep debt and energy tracker with automatic sleep detection.

- **Phone:** Google Sleep API (Play services, Android 10+), from movement and light.
- **Watch or health app:** Health Connect, read-only sleep access (Android 14+).
- **Priority:** what you type or delete, then watch, then phone.
- **Privacy:** no internet permission. Data stays in the app's private storage and is not backed up. Use Settings > Copy my data for backups.

## Build

Every push to `main` builds the APK and attaches it to a release.

Without a signing key, each build uses a throwaway key and cannot update an earlier install. To sign with your own key, add the Actions secrets `RIDGELINE_KEYSTORE_B64` (base64 of a keystore whose alias is `ridgeline`) and `RIDGELINE_STORE_PASSWORD`. Never commit the keystore.
