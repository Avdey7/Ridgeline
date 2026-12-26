package com.avdey.ridgeline;

import android.Manifest;
import android.annotation.SuppressLint;
import android.annotation.TargetApi;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothGatt;
import android.bluetooth.BluetoothGattCallback;
import android.bluetooth.BluetoothGattCharacteristic;
import android.bluetooth.BluetoothGattDescriptor;
import android.bluetooth.BluetoothGattService;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothProfile;
import android.bluetooth.le.BluetoothLeScanner;
import android.bluetooth.le.ScanCallback;
import android.bluetooth.le.ScanRecord;
import android.bluetooth.le.ScanResult;
import android.bluetooth.le.ScanSettings;
import android.content.Context;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.ParcelUuid;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * Live pulse from a band that shares it over Bluetooth ("Share HR" on a Xiaomi band). It uses the standard heart rate
 * service, only listens, and runs only while the person is measuring. Everything here happens on the main thread.
 */
@TargetApi(31)
@SuppressLint("MissingPermission")   // checked in allowed(), and a permission taken away midway is caught
final class LivePulse {
    interface Listener { void on(String state, int bpm, String name); }

    static final String[] PERMISSIONS = {Manifest.permission.BLUETOOTH_SCAN, Manifest.permission.BLUETOOTH_CONNECT};
    private static final UUID SERVICE = UUID.fromString("0000180d-0000-1000-8000-00805f9b34fb"),
        MEASURE = UUID.fromString("00002a37-0000-1000-8000-00805f9b34fb"), NOTIFY = UUID.fromString("00002902-0000-1000-8000-00805f9b34fb");
    private static final Pattern BAND = Pattern.compile("(?i)\\b(xiaomi|redmi|mi)\\b.*\\b(band|watch)\\b");
    private static final int SCAN_MS = 12000, SETTLE_MS = 2500, CONNECT_MS = 12000, FIRST_MS = 25000;

    private static final class Found { BluetoothDevice device; String name = ""; int rssi; boolean heart; }

    private final Context context;
    private final Listener listener;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final Map<String, Found> found = new HashMap<>();
    private final ArrayDeque<Found> queue = new ArrayDeque<>();
    private BluetoothLeScanner scanner;
    private BluetoothGatt gatt;
    private String name = "";
    private boolean running, choosing, streaming;

    LivePulse(Context c, Listener l) { context = c; listener = l; }

    static boolean supported(Context c) { return Build.VERSION.SDK_INT >= 31 && c.getPackageManager().hasSystemFeature(PackageManager.FEATURE_BLUETOOTH_LE); }

    static boolean allowed(Context c) {
        for (String p : PERMISSIONS) if (c.checkSelfPermission(p) != PackageManager.PERMISSION_GRANTED) return false;
        return true;
    }

    boolean running() { return running; }

    void start() {
        stop();
        try {
            BluetoothManager m = context.getSystemService(BluetoothManager.class);
            BluetoothAdapter a = m == null ? null : m.getAdapter();
            scanner = a == null || !a.isEnabled() ? null : a.getBluetoothLeScanner();
            if (scanner == null) { listener.on("off", 0, ""); return; }
            running = true;
            listener.on("search", 0, "");
            scanner.startScan(null, new ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build(), scan);
            main.postDelayed(this::choose, SCAN_MS);
        } catch (SecurityException | IllegalStateException e) { finish("none"); }
    }

    void stop() {
        running = choosing = streaming = false;
        main.removeCallbacksAndMessages(null);
        stopScan();
        drop();
        found.clear();
        queue.clear();
        name = "";
    }

    private void finish(String state) { String n = name; stop(); listener.on(state, 0, n); }

    private void stopScan() {
        try { if (scanner != null) scanner.stopScan(scan); }
        catch (SecurityException | IllegalStateException ignored) { /* Bluetooth was switched off, so it has already stopped */ }
        scanner = null;
    }

    private void drop() {
        BluetoothGatt g = gatt;
        gatt = null;
        try { if (g != null) { g.disconnect(); g.close(); } }
        catch (SecurityException ignored) { /* permission taken away, the system closes it */ }
    }

    private static String safeName(BluetoothDevice d) { String n = d.getName(); return n == null ? "" : n; }

    private final ScanCallback scan = new ScanCallback() {
        @Override public void onScanResult(int type, ScanResult r) {
            if (!running || scanner == null) return;
            ScanRecord rec = r.getScanRecord();
            Found f = found.get(r.getDevice().getAddress());
            boolean known = f != null;
            if (!known) f = new Found();
            try {
                String n = rec == null ? null : rec.getDeviceName();
                if (n == null || n.isEmpty()) n = safeName(r.getDevice());
                if (!n.isEmpty()) f.name = n;
            } catch (SecurityException e) { finish("none"); return; }
            if (rec != null && rec.getServiceUuids() != null && rec.getServiceUuids().contains(new ParcelUuid(SERVICE))) f.heart = true;
            f.device = r.getDevice();
            f.rssi = r.getRssi();
            if (!known && (f.heart || BAND.matcher(f.name).find())) found.put(f.device.getAddress(), f);
            // Once something shares a pulse, wait a moment in case another one is nearer.
            if (f.heart && !choosing) { choosing = true; main.postDelayed(LivePulse.this::choose, SETTLE_MS); }
        }
        @Override public void onScanFailed(int code) { if (running && scanner != null) finish("none"); }
    };

    /** Your own paired band first, then anything sharing a pulse, then other bands by name. Nearest wins a tie. */
    private void choose() {
        if (!running || scanner == null) return;
        main.removeCallbacksAndMessages(null);
        stopScan();
        try {
            BluetoothAdapter a = context.getSystemService(BluetoothManager.class).getAdapter();
            for (BluetoothDevice d : a.getBondedDevices()) {
                if (found.containsKey(d.getAddress()) || !BAND.matcher(safeName(d)).find()) continue;
                Found f = new Found();   // already connected to Mi Fitness, so it may not announce itself
                f.device = d; f.name = safeName(d); f.rssi = -100;
                found.put(d.getAddress(), f);
            }
            List<Found> all = new ArrayList<>(found.values());
            Map<Found, Integer> score = new HashMap<>();
            for (Found f : all) score.put(f, f.rssi + (f.heart ? 1000 : 0) + (f.device.getBondState() == BluetoothDevice.BOND_BONDED ? 2000 : 0));
            all.sort((x, y) -> score.get(y) - score.get(x));
            for (Found f : all) if (f.heart || f.device.getBondState() == BluetoothDevice.BOND_BONDED) queue.add(f);   // never poke at a stranger's band
        } catch (SecurityException e) { finish("none"); return; }
        next();
    }

    private void next() {
        if (!running) return;
        main.removeCallbacksAndMessages(null);
        drop();
        Found f = queue.poll();
        if (f == null) { finish("none"); return; }
        name = f.name;
        listener.on("connect", 0, name);
        try { gatt = f.device.connectGatt(context, false, link, BluetoothDevice.TRANSPORT_LE); }
        catch (SecurityException e) { finish("none"); return; }
        main.postDelayed(this::next, CONNECT_MS);
    }

    /** Android calls these on its own thread. Each one hops to the main thread and is ignored if it is about an old connection. */
    private final BluetoothGattCallback link = new BluetoothGattCallback() {
        private void on(BluetoothGatt g, Runnable r) {
            main.post(() -> {
                if (!running || g != gatt) return;
                try { r.run(); } catch (SecurityException e) { finish("none"); }
            });
        }
        @Override public void onConnectionStateChange(BluetoothGatt g, int status, int state) {
            on(g, () -> {
                if (state == BluetoothProfile.STATE_CONNECTED) { if (!g.discoverServices()) next(); }
                else if (state == BluetoothProfile.STATE_DISCONNECTED) { if (streaming) finish("lost"); else next(); }
            });
        }
        @Override public void onServicesDiscovered(BluetoothGatt g, int status) { on(g, () -> { if (!listen(g)) next(); }); }
        @Override public void onDescriptorWrite(BluetoothGatt g, BluetoothGattDescriptor d, int status) {
            on(g, () -> { if (status != BluetoothGatt.GATT_SUCCESS) next(); });
        }
        @Override public void onCharacteristicChanged(BluetoothGatt g, BluetoothGattCharacteristic c, byte[] value) { heard(g, value); }
        @SuppressWarnings("deprecation")   // Android 12 calls this one instead
        @Override public void onCharacteristicChanged(BluetoothGatt g, BluetoothGattCharacteristic c) { heard(g, c.getValue()); }

        private void heard(BluetoothGatt g, byte[] value) {
            int bpm = PulsePacket.bpm(value);
            on(g, () -> {
                if (bpm == PulsePacket.BAD) return;
                if (!streaming) { streaming = true; main.removeCallbacksAndMessages(null); }
                listener.on(bpm == PulsePacket.NO_SKIN ? "loose" : "on", bpm, name);
            });
        }
    };

    @SuppressWarnings("deprecation")
    private boolean listen(BluetoothGatt g) {
        BluetoothGattService s = g.getService(SERVICE);
        BluetoothGattCharacteristic c = s == null ? null : s.getCharacteristic(MEASURE);
        BluetoothGattDescriptor d = c == null ? null : c.getDescriptor(NOTIFY);
        if (d == null || !g.setCharacteristicNotification(c, true)) return false;
        byte[] on = BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE;
        if (Build.VERSION.SDK_INT >= 33) { if (g.writeDescriptor(d, on) != 0) return false; }
        else { d.setValue(on); if (!g.writeDescriptor(d)) return false; }
        main.removeCallbacksAndMessages(null);
        main.postDelayed(() -> { if (running && !streaming) finish("quiet"); }, FIRST_MS);
        return true;
    }
}
