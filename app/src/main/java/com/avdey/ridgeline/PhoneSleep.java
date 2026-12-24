package com.avdey.ridgeline;

import android.Manifest;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;

import com.google.android.gms.location.ActivityRecognition;
import com.google.android.gms.location.SleepSegmentRequest;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Subscribes to Google's Sleep API and keeps the detected nights in this app's private storage. */
final class PhoneSleep {
    private static final String PREFS = "phone_sleep", SEGMENTS = "segments", WANTED = "wanted", STATUS = "status";
    private static final int MAX = 60;

    private PhoneSleep() {}

    static boolean allowed(Context c) {
        return c.checkSelfPermission(Manifest.permission.ACTIVITY_RECOGNITION) == PackageManager.PERMISSION_GRANTED;
    }

    static boolean wanted(Context c) { return prefs(c).getBoolean(WANTED, false); }

    static String status(Context c) { return prefs(c).getString(STATUS, ""); }

    static void start(Context c) {
        Context app = c.getApplicationContext();
        prefs(app).edit().putBoolean(WANTED, true).apply();
        if (!allowed(app)) return;
        try {
            ActivityRecognition.getClient(app)
                .requestSleepSegmentUpdates(pending(app), SleepSegmentRequest.getDefaultSleepSegmentRequest())
                .addOnSuccessListener(v -> prefs(app).edit().putString(STATUS, "on").apply())
                .addOnFailureListener(e -> prefs(app).edit().putString(STATUS, "error").apply());
        } catch (SecurityException e) {
            prefs(app).edit().putString(STATUS, "error").apply();
        }
    }

    static void stop(Context c) {
        Context app = c.getApplicationContext();
        prefs(app).edit().putBoolean(WANTED, false).putString(STATUS, "").apply();
        if (allowed(app)) {
            try { ActivityRecognition.getClient(app).removeSleepSegmentUpdates(pending(app)); }
            catch (SecurityException ignored) { /* permission was withdrawn, so updates have already stopped */ }
        }
    }

    static synchronized void add(Context c, long from, long to) {
        if (to <= from) return;
        try {
            JSONArray old = segments(c), all = new JSONArray();
            for (int i = 0; i < old.length(); i++) {
                JSONObject o = old.getJSONObject(i);
                boolean overlaps = o.getLong("from") < to && o.getLong("to") > from;   // a corrected report replaces the earlier one
                if (!overlaps && old.length() - i < MAX) all.put(o);
            }
            all.put(new JSONObject().put("from", from).put("to", to));
            prefs(c).edit().putString(SEGMENTS, all.toString()).apply();
        } catch (JSONException e) {
            prefs(c).edit().remove(SEGMENTS).apply();
        }
    }

    static JSONArray segments(Context c) {
        try { return new JSONArray(prefs(c).getString(SEGMENTS, "[]")); }
        catch (JSONException e) { return new JSONArray(); }
    }

    private static PendingIntent pending(Context c) {
        // Play services fills in the results, so this must be mutable. The intent is explicit, so it can only reach our receiver.
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (android.os.Build.VERSION.SDK_INT >= 31) flags |= PendingIntent.FLAG_MUTABLE;
        return PendingIntent.getBroadcast(c, 1, new Intent(c, SleepReceiver.class), flags);
    }

    private static SharedPreferences prefs(Context c) { return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE); }
}
