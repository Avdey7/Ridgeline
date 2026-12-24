package com.avdey.ridgeline;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Android drops the sleep subscription on reboot and on update, so ask for it again. */
public class RestartReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context c, Intent i) {
        if (PhoneSleep.wanted(c)) PhoneSleep.start(c);
    }
}
