package com.avdey.ridgeline;

/** Reads one Bluetooth "Heart Rate Measurement" message (0x2A37). It comes over the radio, so every length is checked. */
final class PulsePacket {
    static final int BAD = -1, NO_SKIN = 0;

    private PulsePacket() {}

    /** Beats per minute, NO_SKIN when the sensor says it is not touching, or BAD for anything that makes no sense. */
    static int bpm(byte[] d) {
        if (d == null || d.length < 2) return BAD;
        boolean wide = (d[0] & 1) != 0, tellsContact = (d[0] & 4) != 0, contact = (d[0] & 2) != 0;
        if (wide && d.length < 3) return BAD;
        int v = wide ? (d[1] & 0xFF) | (d[2] & 0xFF) << 8 : d[1] & 0xFF;
        if (v == 0 || tellsContact && !contact) return NO_SKIN;
        return v < 25 || v > 240 ? BAD : v;
    }
}
