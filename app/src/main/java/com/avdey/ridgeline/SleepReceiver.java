package com.avdey.ridgeline;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

import com.google.android.gms.location.SleepSegmentEvent;

public class SleepReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context c, Intent i) {
        if (i == null || !SleepSegmentEvent.hasEvents(i)) return;
        for (SleepSegmentEvent e : SleepSegmentEvent.extractEvents(i)) {
            if (e.getStatus() == SleepSegmentEvent.STATUS_SUCCESSFUL) PhoneSleep.add(c, e.getStartTimeMillis(), e.getEndTimeMillis());
        }
    }
}
