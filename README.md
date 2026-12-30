# Ridgeline for Android

Sleep debt and energy tracker with automatic sleep detection.

- **Phone:** Google Sleep API (Play services, Android 10+), from movement and light.
- **Band or watch:** Health Connect, read-only access to sleep and heart rate (Android 14+). Built around the Xiaomi Smart Band 11 through Mi Fitness, with a setup guide in Me > Watch or band. Other bands that write sleep to Health Connect work too.
- **Priority:** what you type or delete, then watch, then phone. If the band has a night you typed yourself, the app offers to use the band's instead.
- **Check-up:** five questions at first launch set the body clock, targets and starting estimate. They ask for the same sleep times as the ultra-short Munich ChronoType Questionnaire, in our own words.
- **Night details:** time asleep, time awake, stages, and sleeping heart rate against your own usual.
- **Pulse:** the last 24 hours from Health Connect, refreshed while the app is open, and a live reading over the standard Bluetooth heart rate service (Android 12+). On a Xiaomi band, turn on Settings > Share HR first. Bluetooth runs only while measuring.
- **Weekly focus:** one habit to work on, chosen from your nights.
- **Reminders:** optional, for winding down, the last coffee and a morning check.
- **Privacy:** no internet permission. Data stays in the app's private storage. Use Me > Save a backup before uninstalling.

## Build

Every push to `main` builds the APK and attaches it to a release.

Builds are signed with a key held in the Actions secrets `RIDGELINE_KEYSTORE_B64` and `RIDGELINE_STORE_PASSWORD`, so each one installs over the last and keeps the saved nights. The build stops if the signature does not match. A fork needs its own key, with the alias `ridgeline`, and its own fingerprint in the workflow. Never commit the keystore.
