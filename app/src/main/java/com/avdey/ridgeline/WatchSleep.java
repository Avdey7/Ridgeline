package com.avdey.ridgeline;

import android.annotation.TargetApi;
import android.content.Context;
import android.content.pm.PackageManager;
import android.health.connect.HealthConnectException;
import android.health.connect.HealthConnectManager;
import android.health.connect.ReadRecordsRequestUsingFilters;
import android.health.connect.ReadRecordsResponse;
import android.health.connect.TimeInstantRangeFilter;
import android.health.connect.datatypes.SleepSessionRecord;
import android.os.Build;
import android.os.OutcomeReceiver;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.time.Duration;
import java.time.Instant;
import java.util.function.Consumer;

/** Reads sleep that a watch, band or other app saved to Health Connect. Built into Android 14 and later. */
@TargetApi(34)
final class WatchSleep {
    static final String PERMISSION = "android.permission.health.READ_SLEEP";

    private WatchSleep() {}

    static boolean supported() { return Build.VERSION.SDK_INT >= 34; }

    static boolean allowed(Context c) {
        return supported() && c.checkSelfPermission(PERMISSION) == PackageManager.PERMISSION_GRANTED;
    }

    static void read(Context c, Consumer<JSONArray> done) {
        HealthConnectManager m = c.getSystemService(HealthConnectManager.class);
        if (m == null || !allowed(c)) { done.accept(new JSONArray()); return; }
        Instant now = Instant.now();
        TimeInstantRangeFilter range = new TimeInstantRangeFilter.Builder()
            .setStartTime(now.minus(Duration.ofDays(29))).setEndTime(now).build();
        ReadRecordsRequestUsingFilters<SleepSessionRecord> request =
            new ReadRecordsRequestUsingFilters.Builder<>(SleepSessionRecord.class).setTimeRangeFilter(range).setPageSize(500).build();
        m.readRecords(request, c.getMainExecutor(), new OutcomeReceiver<ReadRecordsResponse<SleepSessionRecord>, HealthConnectException>() {
            @Override public void onResult(ReadRecordsResponse<SleepSessionRecord> response) {
                JSONArray out = new JSONArray();
                for (SleepSessionRecord r : response.getRecords()) {
                    long awake = 0;
                    for (SleepSessionRecord.Stage s : r.getStages()) {
                        int t = s.getType();
                        if (t == SleepSessionRecord.StageType.STAGE_TYPE_AWAKE
                            || t == SleepSessionRecord.StageType.STAGE_TYPE_AWAKE_IN_BED
                            || t == SleepSessionRecord.StageType.STAGE_TYPE_AWAKE_OUT_OF_BED) {
                            awake += Duration.between(s.getStartTime(), s.getEndTime()).toMillis();
                        }
                    }
                    try {
                        out.put(new JSONObject().put("from", r.getStartTime().toEpochMilli())
                            .put("to", r.getEndTime().toEpochMilli()).put("awake", awake));
                    } catch (JSONException ignored) { /* only thrown for non-finite numbers */ }
                }
                done.accept(out);
            }
            @Override public void onError(HealthConnectException e) { done.accept(new JSONArray()); }
        });
    }
}
