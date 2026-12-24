package com.avdey.ridgeline;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.provider.Settings;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.IOException;

/** Shows the bundled Ridgeline page and hands it the nights that the phone or a watch detected. */
public class MainActivity extends Activity {
    private static final String HOST = "ridgeline.local", HOME = "https://" + HOST + "/index.html";
    private static final int ASK_PHONE = 1, ASK_WATCH = 2;
    private WebView web;
    private volatile String watch = "[]";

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
        refresh();
    }

    @Override protected void onDestroy() { web.destroy(); super.onDestroy(); }

    private void refresh() {
        if (WatchSleep.allowed(this)) WatchSleep.read(this, a -> { watch = a.toString(); tellPage(); });
        else { watch = "[]"; tellPage(); }
    }

    private void tellPage() {
        if (!isDestroyed()) web.evaluateJavascript("self.ridgeSync&&self.ridgeSync()", null);
    }

    private void openAppSettings() {
        startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", getPackageName(), null)));
    }

    /** What the page may ask the phone to do. Nothing here takes free text or a path from the page. */
    private final class Bridge {
        @JavascriptInterface public String read() {
            try {
                return new JSONObject()
                    .put("phoneOn", PhoneSleep.wanted(MainActivity.this) && PhoneSleep.allowed(MainActivity.this))
                    .put("phoneStatus", PhoneSleep.status(MainActivity.this))
                    .put("watchSupported", WatchSleep.supported())
                    .put("watchOn", WatchSleep.allowed(MainActivity.this))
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
        @JavascriptInterface public void watch() {
            runOnUiThread(() -> { if (WatchSleep.supported()) requestPermissions(new String[]{WatchSleep.PERMISSION}, ASK_WATCH); });
        }
    }

    private final class Pages extends WebViewClient {
        @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
            String path = r.getUrl().getPath();
            if (HOST.equals(r.getUrl().getHost()) && path != null) {
                String type = path.equals("/index.html") ? "text/html" : path.equals("/model.js") ? "text/javascript"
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
