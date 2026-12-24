package com.avdey.ridgeline;

import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

public class ReminderReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context c, Intent i) {
        String kind = i.getStringExtra(Reminders.KIND);
        boolean wind = "wind".equals(kind);
        if (!wind && !"coffee".equals(kind) || !Reminders.allowed(c)) return;
        Reminders.channel(c);
        PendingIntent open = PendingIntent.getActivity(c, 0, new Intent(c, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
        Notification n = new Notification.Builder(c, Reminders.CHANNEL)
            .setSmallIcon(R.drawable.ic_moon)
            .setContentTitle(wind ? "Time to wind down" : "Last call for coffee")
            .setContentText(wind ? "Lights out in about an hour." : "Later caffeine can still be working at bedtime.")
            .setContentIntent(open).setAutoCancel(true).setTimeoutAfter(2 * 60 * 60 * 1000L).build();
        c.getSystemService(NotificationManager.class).notify(wind ? 1 : 2, n);
    }
}
