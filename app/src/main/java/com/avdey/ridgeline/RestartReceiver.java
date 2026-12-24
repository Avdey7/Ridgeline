package com.avdey.ridgeline;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Android drops the sleep subscription and every alarm on reboot and on update, so set them again. */
public class RestartReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context c, Intent i) {
        if (PhoneSleep.wanted(c)) PhoneSleep.start(c);
        Reminders.schedule(c);
    }
}
