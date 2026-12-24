package com.avdey.ridgeline;

import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONException;

/** Sets wind-down and coffee reminders. The page sends only times and a kind; the wording lives in ReminderReceiver. */
final class Reminders {
    static final String CHANNEL = "reminders", KIND = "kind";
    private static final String PREFS = "reminders", PLAN = "plan";
    private static final int MAX = 14, BASE = 100;
    private static final long WEEK = 8L * 24 * 60 * 60 * 1000;

    private Reminders() {}

    static boolean allowed(Context c) { return c.getSystemService(NotificationManager.class).areNotificationsEnabled(); }

    static void channel(Context c) {
        NotificationChannel ch = new NotificationChannel(CHANNEL, "Sleep reminders", NotificationManager.IMPORTANCE_DEFAULT);
        c.getSystemService(NotificationManager.class).createNotificationChannel(ch);
    }

    static synchronized void set(Context c, String json) {
        JSONArray clean = new JSONArray();
        try {
            JSONArray in = new JSONArray(json);
            long now = System.currentTimeMillis();
            for (int i = 0; i < in.length() && clean.length() < MAX; i++) {
                JSONArray one = in.getJSONArray(i);
                long t = one.getLong(0);
                String kind = one.getString(1);
                if (t > now && t < now + WEEK && (kind.equals("wind") || kind.equals("coffee"))) clean.put(new JSONArray().put(t).put(kind));
            }
        } catch (JSONException e) { return; }
        String plan = clean.toString();
        if (plan.equals(prefs(c).getString(PLAN, ""))) return;
        prefs(c).edit().putString(PLAN, plan).apply();
        schedule(c);
    }

    /** Also called after a reboot or update, when Android has forgotten every alarm. */
    static synchronized void schedule(Context c) {
        AlarmManager am = c.getSystemService(AlarmManager.class);
        for (int i = 0; i < MAX; i++) am.cancel(pending(c, i, ""));
        try {
            JSONArray plan = new JSONArray(prefs(c).getString(PLAN, "[]"));
            long now = System.currentTimeMillis();
            for (int i = 0; i < plan.length() && i < MAX; i++) {
                long t = plan.getJSONArray(i).getLong(0);
                if (t > now) am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, t, pending(c, i, plan.getJSONArray(i).getString(1)));
            }
        } catch (JSONException e) { prefs(c).edit().remove(PLAN).apply(); }
    }

    private static PendingIntent pending(Context c, int i, String kind) {
        Intent intent = new Intent(c, ReminderReceiver.class).putExtra(KIND, kind);
        return PendingIntent.getBroadcast(c, BASE + i, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static SharedPreferences prefs(Context c) { return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE); }
}
