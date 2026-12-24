package com.avdey.ridgeline;

import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

public class ReminderReceiver extends BroadcastReceiver {
    private static final String[] KINDS = {"wind", "coffee", "morning"},
        TITLES = {"Time to wind down", "Last call for coffee", "Good morning"},
        TEXTS = {"Lights out in about an hour.", "Later caffeine can still be working at bedtime.", "Tap to see how you slept."};

    static boolean knows(String kind) { return index(kind) >= 0; }

    private static int index(String kind) {
        for (int i = 0; i < KINDS.length; i++) if (KINDS[i].equals(kind)) return i;
        return -1;
    }

    @Override public void onReceive(Context c, Intent i) {
        int k = index(i.getStringExtra(Reminders.KIND));
        if (k < 0 || !Reminders.allowed(c)) return;
        Reminders.channel(c);
        PendingIntent open = PendingIntent.getActivity(c, 0, new Intent(c, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
        Notification n = new Notification.Builder(c, Reminders.CHANNEL)
            .setSmallIcon(R.drawable.ic_moon).setContentTitle(TITLES[k]).setContentText(TEXTS[k])
            .setContentIntent(open).setAutoCancel(true).setTimeoutAfter(2 * 60 * 60 * 1000L).build();
        c.getSystemService(NotificationManager.class).notify(k + 1, n);
    }
}
