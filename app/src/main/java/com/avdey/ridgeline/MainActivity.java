package com.avdey.ridgeline;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import android.os.Build;
import android.provider.AlarmClock;
import android.provider.Settings;
import android.view.HapticFeedbackConstants;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/** Shows the bundled Ridgeline page and hands it the nights that the phone or a watch detected. */
public class MainActivity extends Activity {
    private static final String HOST = "ridgeline.local", HOME = "https://" + HOST + "/index.html";
    private static final int ASK_PHONE = 1, ASK_WATCH = 2, ASK_NOTIFY = 3, SAVE = 4, OPEN = 5;
    private static final String[] MI_APPS = {"com.xiaomi.wearable", "com.mi.health"};   // Mi Fitness, global and China
    private static final int MAX_BACKUP = 4 * 1024 * 1024;
    private WebView web;
    private volatile String watch = "[]";
    private String backup;

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        web.setBackgroundColor(0xFF0B2226);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.getSettings().setAllowFileAccess(false);
        web.getSettings().setAllowContentAccess(false);
        web.setWebViewClient(new Pages());
        // Safe here because the WebView can only ever show our own bundled files (see Pages).
        web.addJavascriptInterface(new Bridge(), "RidgeNative");
        setContentView(web);
        web.loadUrl(HOME);
    }

    @Override protected void onResume() {
        super.onResume();
        if (PhoneSleep.wanted(this)) PhoneSleep.start(this);
        refresh();
    }

    @Override public void onRequestPermissionsResult(int code, String[] names, int[] results) {
        super.onRequestPermissionsResult(code, names, results);
        if (code == ASK_PHONE) {
            if (PhoneSleep.allowed(this)) PhoneSleep.start(this);
            else if (!shouldShowRequestPermissionRationale(Manifest.permission.ACTIVITY_RECOGNITION)) openAppSettings();
        }
        if (code == ASK_NOTIFY && !Reminders.allowed(this)) run("self.ridgeDenied&&self.ridgeDenied()");
        refresh();
    }

    /** Back closes a sheet or returns to Today first, and only then leaves the app. */
    @SuppressWarnings("deprecation")
    @Override public void onBackPressed() {
        web.evaluateJavascript("!!(self.ridgeBack&&self.ridgeBack())", handled -> { if (!"true".equals(handled)) moveTaskToBack(true); });
    }

    @Override protected void onActivityResult(int code, int result, Intent data) {
        super.onActivityResult(code, result, data);
        String text = backup;
        if (code == SAVE) backup = null;
        if (result != RESULT_OK || data == null || data.getData() == null) return;
        try {
            if (code == SAVE && text != null) {
                try (OutputStream out = getContentResolver().openOutputStream(data.getData(), "wt")) {
                    if (out == null) throw new IOException("no stream");
                    out.write(text.getBytes(StandardCharsets.UTF_8));
                }
                run("self.ridgeSay&&self.ridgeSay('Backup saved')");
            } else if (code == OPEN) {
                try (InputStream in = getContentResolver().openInputStream(data.getData())) {
                    if (in == null) throw new IOException("no stream");
                    ByteArrayOutputStream all = new ByteArrayOutputStream();
                    byte[] buf = new byte[8192];
                    for (int n; (n = in.read(buf)) > 0; ) {
                        all.write(buf, 0, n);
                        if (all.size() > MAX_BACKUP) throw new IOException("too large");
                    }
                    // Passed as a quoted string, then checked field by field in cleanBackup, because any app can write to a shared folder.
                    run("self.ridgeRestore&&self.ridgeRestore(" + JSONObject.quote(new String(all.toByteArray(), StandardCharsets.UTF_8)) + ")");
                }
            }
        } catch (IOException | SecurityException e) {
            run("self.ridgeSay&&self.ridgeSay('That file could not be used')");
        }
    }

    @Override protected void onDestroy() { web.destroy(); super.onDestroy(); }

    private void refresh() {
        if (WatchSleep.allowed(this)) WatchSleep.read(this, a -> { watch = a.toString(); tellPage(); });
        else { watch = "[]"; tellPage(); }
    }

    private void tellPage() {
        run("self.ridgeSync&&self.ridgeSync()");
    }

    private void run(String js) {
        if (!isDestroyed()) web.evaluateJavascript(js, null);
    }

    private String mi() {
        for (String app : MI_APPS) if (getPackageManager().getLaunchIntentForPackage(app) != null) return app;
        return null;
    }

    private void openAppSettings() {
        startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", getPackageName(), null)));
    }

    /** What the page may ask the phone to do. Backups go only to a file the person picks. */
    private final class Bridge {
        @JavascriptInterface public String read() {
            try {
                return new JSONObject()
                    .put("phoneOn", PhoneSleep.wanted(MainActivity.this) && PhoneSleep.allowed(MainActivity.this))
                    .put("phoneStatus", PhoneSleep.status(MainActivity.this))
                    .put("watchSupported", WatchSleep.supported())
                    .put("watchOn", WatchSleep.allowed(MainActivity.this))
                    .put("heartOn", WatchSleep.heartAllowed(MainActivity.this))
                    .put("mi", mi() != null)
                    .put("notify", Reminders.allowed(MainActivity.this))
                    .put("phone", PhoneSleep.segments(MainActivity.this))
                    .put("watch", new JSONArray(watch)).toString();
            } catch (JSONException e) { return "{}"; }
        }
        @JavascriptInterface public void phone(boolean on) {
            runOnUiThread(() -> {
                if (!on) PhoneSleep.stop(MainActivity.this);
                else if (PhoneSleep.allowed(MainActivity.this)) PhoneSleep.start(MainActivity.this);
                else requestPermissions(new String[]{Manifest.permission.ACTIVITY_RECOGNITION}, ASK_PHONE);
                tellPage();
            });
        }
        @JavascriptInterface public void tick() {
            runOnUiThread(() -> web.performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP));
        }
        @JavascriptInterface public void remind(String plan) { Reminders.set(getApplicationContext(), plan); }
        @JavascriptInterface public void askNotify() {
            runOnUiThread(() -> {
                Reminders.channel(MainActivity.this);
                boolean ask = Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED;
                if (ask) requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, ASK_NOTIFY);
                else startActivity(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName()));
            });
        }
        @JavascriptInterface public void saveBackup(String text) {
            if (text == null || text.length() > MAX_BACKUP) return;
            runOnUiThread(() -> { backup = text; choose(new Intent(Intent.ACTION_CREATE_DOCUMENT).putExtra(Intent.EXTRA_TITLE, "ridgeline-backup.json"), SAVE); });
        }
        /** Opens Mi Fitness, its settings page (battery and permissions) or its store page. */
        @JavascriptInterface public void openMi(String what) {
            runOnUiThread(() -> {
                String app = mi();
                Intent i = app == null ? new Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=" + MI_APPS[0]))
                    : "settings".equals(what) ? new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", app, null))
                    : getPackageManager().getLaunchIntentForPackage(app);
                try { if (i != null) startActivity(i); }
                catch (ActivityNotFoundException e) { run("self.ridgeSay&&self.ridgeSay('Could not open that')"); }
            });
        }
        /** Hands the time to the phone's own clock app, which shows it for the person to confirm. */
        @JavascriptInterface public void alarm(int hour, int minute) {
            if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return;
            runOnUiThread(() -> {
                try { startActivity(new Intent(AlarmClock.ACTION_SET_ALARM).putExtra(AlarmClock.EXTRA_HOUR, hour).putExtra(AlarmClock.EXTRA_MINUTES, minute).putExtra(AlarmClock.EXTRA_MESSAGE, "Ridgeline")); }
                catch (ActivityNotFoundException | SecurityException e) { run("self.ridgeSay&&self.ridgeSay('No clock app could set that')"); }
            });
        }
        @JavascriptInterface public void openBackup() { runOnUiThread(() -> choose(new Intent(Intent.ACTION_OPEN_DOCUMENT), OPEN)); }

        private void choose(Intent i, int code) {
            try { startActivityForResult(i.addCategory(Intent.CATEGORY_OPENABLE).setType(code == SAVE ? "application/json" : "*/*"), code); }
            catch (ActivityNotFoundException e) { run("self.ridgeSay&&self.ridgeSay('No file app found')"); }
        }
        @JavascriptInterface public void watch() {
            runOnUiThread(() -> { if (WatchSleep.supported()) requestPermissions(new String[]{WatchSleep.SLEEP, WatchSleep.HEART}, ASK_WATCH); });
        }
    }

    private final class Pages extends WebViewClient {
        @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
            String path = r.getUrl().getPath();
            if (HOST.equals(r.getUrl().getHost()) && path != null) {
                String type = path.equals("/index.html") ? "text/html" : path.equals("/model.js") || path.equals("/app.js") ? "text/javascript"
                    : path.matches("/font-[0-9]+\\.woff2") ? "font/woff2" : null;   // allow-list, so no path traversal
                if (type != null) {
                    try { return new WebResourceResponse(type, type.startsWith("text") ? "utf-8" : null, getAssets().open(path.substring(1))); }
                    catch (IOException ignored) { /* falls through to the empty answer */ }
                }
            }
            return new WebResourceResponse("text/plain", "utf-8", 404, "Not found", null, new ByteArrayInputStream(new byte[0]));
        }
        @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
            Uri u = r.getUrl();
            if (HOST.equals(u.getHost())) return false;
            if ("https".equals(u.getScheme())) {   // study links open in the real browser, never beside the bridge
                try { startActivity(new Intent(Intent.ACTION_VIEW, u).addCategory(Intent.CATEGORY_BROWSABLE)); }
                catch (ActivityNotFoundException ignored) { /* no browser installed */ }
            }
            return true;
        }
    }
}
