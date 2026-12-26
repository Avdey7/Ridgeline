package com.avdey.ridgeline;

import android.annotation.TargetApi;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.health.connect.AggregateRecordsRequest;
import android.health.connect.AggregateRecordsResponse;
import android.health.connect.HealthConnectException;
import android.health.connect.HealthConnectManager;
import android.health.connect.ReadRecordsRequestUsingFilters;
import android.health.connect.ReadRecordsResponse;
import android.health.connect.TimeInstantRangeFilter;
import android.health.connect.datatypes.DataOrigin;
import android.health.connect.datatypes.HeartRateRecord;
import android.health.connect.datatypes.SleepSessionRecord;
import android.os.Build;
import android.os.OutcomeReceiver;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.time.Duration;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.BiConsumer;
import java.util.function.Consumer;

/**
 * Reads what a band or watch saved to Health Connect (built into Android 14 and later): sleep with its stages,
 * the average and lowest heart rate inside each sleep, and the heart rate of the last 24 hours. Nothing else is requested or read.
 */
@TargetApi(34)
final class WatchSleep {
    static final String SLEEP = "android.permission.health.READ_SLEEP", HEART = "android.permission.health.READ_HEART_RATE";
    private static final String PREFS = "watch_sleep", HR = "hr";
    private static final long TWO_DAYS = 2L * 24 * 60 * 60 * 1000;

    private WatchSleep() {}

    static boolean supported() { return Build.VERSION.SDK_INT >= 34; }

    static boolean allowed(Context c) { return supported() && granted(c, SLEEP); }

    static boolean heartAllowed(Context c) { return supported() && granted(c, HEART); }

    private static boolean granted(Context c, String p) { return c.checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED; }

    /** Calls back with the sleeps straight away, then once more when heart rate has been added. */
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
                List<SleepSessionRecord> all = response.getRecords();
                JSONArray out = new JSONArray();
                for (SleepSessionRecord r : all) out.put(toJson(r));
                done.accept(out);
                if (heartAllowed(c) && !all.isEmpty()) heart(c, m, all, out, all.size() - 1, done);
            }
            @Override public void onError(HealthConnectException e) { done.accept(new JSONArray()); }
        });
    }

    /** The last 24 hours of heart rate as [time, bpm] pairs from one app: Mi Fitness if it has any, otherwise whichever has the most. */
    static void pulse(Context c, List<String> first, BiConsumer<JSONArray, Boolean> done) {
        HealthConnectManager m = heartAllowed(c) ? c.getSystemService(HealthConnectManager.class) : null;
        if (m == null) { done.accept(new JSONArray(), false); return; }
        Instant now = Instant.now();
        TimeInstantRangeFilter range = new TimeInstantRangeFilter.Builder().setStartTime(now.minus(Duration.ofDays(1))).setEndTime(now).build();
        ReadRecordsRequestUsingFilters<HeartRateRecord> request =
            new ReadRecordsRequestUsingFilters.Builder<>(HeartRateRecord.class).setTimeRangeFilter(range).setAscending(false).setPageSize(3000).build();
        m.readRecords(request, c.getMainExecutor(), new OutcomeReceiver<ReadRecordsResponse<HeartRateRecord>, HealthConnectException>() {
            @Override public void onResult(ReadRecordsResponse<HeartRateRecord> response) {
                Map<String, JSONArray> by = new HashMap<>();
                for (HeartRateRecord r : response.getRecords()) {
                    JSONArray a = by.computeIfAbsent(r.getMetadata().getDataOrigin().getPackageName(), k -> new JSONArray());
                    for (HeartRateRecord.HeartRateSample s : r.getSamples()) a.put(new JSONArray().put(s.getTime().toEpochMilli()).put(s.getBeatsPerMinute()));
                }
                JSONArray best = new JSONArray();
                for (String app : first) if (by.containsKey(app) && by.get(app).length() > 0) { done.accept(by.get(app), true); return; }
                for (JSONArray a : by.values()) if (a.length() > best.length()) best = a;
                done.accept(best, false);
            }
            // Usually a rate limit. Keep what is on screen and try again in a minute.
            @Override public void onError(HealthConnectException e) { /* nothing to show */ }
        });
    }

    private static JSONObject toJson(SleepSessionRecord r) {
        JSONObject o = new JSONObject();
        try {
            long start = r.getStartTime().toEpochMilli(), awake = 0;
            JSONArray stages = new JSONArray();
            for (SleepSessionRecord.Stage s : r.getStages()) {
                String code = code(s.getType());
                long ms = Duration.between(s.getStartTime(), s.getEndTime()).toMillis();
                if (code.equals("w")) awake += ms;
                if (!code.isEmpty()) stages.put(new JSONArray().put(code).put((s.getStartTime().toEpochMilli() - start) / 60000).put(ms / 60000));
            }
            o.put("from", start).put("to", r.getEndTime().toEpochMilli()).put("awake", awake).put("stages", stages)
                .put("app", r.getMetadata().getDataOrigin().getPackageName());
        } catch (JSONException ignored) { /* only thrown for non-finite numbers */ }
        return o;
    }

    private static String code(int type) {
        switch (type) {
            case SleepSessionRecord.StageType.STAGE_TYPE_AWAKE:
            case SleepSessionRecord.StageType.STAGE_TYPE_AWAKE_IN_BED:
            case SleepSessionRecord.StageType.STAGE_TYPE_AWAKE_OUT_OF_BED: return "w";
            case SleepSessionRecord.StageType.STAGE_TYPE_SLEEPING_LIGHT: return "l";
            case SleepSessionRecord.StageType.STAGE_TYPE_SLEEPING_DEEP: return "d";
            case SleepSessionRecord.StageType.STAGE_TYPE_SLEEPING_REM: return "r";
            default: return "";
        }
    }

    /** One night at a time, newest first. Nights older than two days are answered from the cache, because they no longer change. */
    private static void heart(Context c, HealthConnectManager m, List<SleepSessionRecord> all, JSONArray out, int i, Consumer<JSONArray> done) {
        if (i < 0) { done.accept(out); return; }
        SleepSessionRecord r = all.get(i);
        long from = r.getStartTime().toEpochMilli(), to = r.getEndTime().toEpochMilli();
        String key = from + "-" + to;
        JSONObject cache = cache(c);
        JSONArray known = cache.optJSONArray(key);
        if (known != null && to < System.currentTimeMillis() - TWO_DAYS) {
            put(out, i, known.optLong(0), known.optLong(1));
            c.getMainExecutor().execute(() -> heart(c, m, all, out, i - 1, done));
            return;
        }
        DataOrigin origin = r.getMetadata().getDataOrigin();
        TimeInstantRangeFilter range = new TimeInstantRangeFilter.Builder().setStartTime(r.getStartTime()).setEndTime(r.getEndTime()).build();
        AggregateRecordsRequest<Long> request = new AggregateRecordsRequest.Builder<Long>(range)
            .addAggregationType(HeartRateRecord.BPM_AVG).addAggregationType(HeartRateRecord.BPM_MIN).addDataOriginsFilter(origin).build();
        m.aggregate(request, c.getMainExecutor(), new OutcomeReceiver<AggregateRecordsResponse<Long>, HealthConnectException>() {
            @Override public void onResult(AggregateRecordsResponse<Long> response) {
                Long avg = response.get(HeartRateRecord.BPM_AVG), min = response.get(HeartRateRecord.BPM_MIN);
                if (avg != null && min != null) {
                    put(out, i, avg, min);
                    try {
                        prefs(c).edit().putString(HR, trimmed(cache(c)).put(key, new JSONArray().put((long) avg).put((long) min)).toString()).apply();
                    } catch (JSONException ignored) { /* only thrown for non-finite numbers */ }
                }
                heart(c, m, all, out, i - 1, done);
            }
            // Usually a rate limit. Show what is already there and pick up the rest next time the app opens.
            @Override public void onError(HealthConnectException e) { done.accept(out); }
        });
    }

    private static void put(JSONArray out, int i, long avg, long min) {
        try { out.getJSONObject(i).put("hr", avg).put("lo", min); } catch (JSONException ignored) { /* index always exists */ }
    }

    private static JSONObject cache(Context c) {
        try { return new JSONObject(prefs(c).getString(HR, "{}")); } catch (JSONException e) { return new JSONObject(); }
    }

    private static JSONObject trimmed(JSONObject o) { return o.length() > 200 ? new JSONObject() : o; }

    private static SharedPreferences prefs(Context c) { return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE); }
}
