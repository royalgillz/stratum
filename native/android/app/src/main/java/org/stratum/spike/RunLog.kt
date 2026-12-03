package org.stratum.spike

import android.content.Context
import android.os.BatteryManager
import android.os.Build
import android.os.PowerManager
import android.webkit.WebView
import java.io.File
import java.time.Instant

/**
 * The run log, shared as CSV from Spike settings (the device-test rule: CSV, not screenshots). Rows: "tick" once a
 * minute while ListenService runs, "packet" for each packet the page's modem decoded (its hex), "screen-on" and
 * "screen-off", the service's start and stop, notices, "open" with the phone's details and "close" when the app's
 * screen (and with it the page) is destroyed. Every row carries the variant. The reading is the Listen card as the
 * page itself last showed it, written only if the page reported it in the last READING_MS; page_age_s says how long
 * the page has been silent. Nothing is filled in for the page.
 */
object RunLog {
    const val HEADER = "time,event,variant,screen,service,doze,reading,packet_hex,battery_pct,charging,page_age_s,note"
    private const val READING_MS = 90_000L // the page reports every 30 s while it runs (bridge.ts); a throttled page, once a minute
    private var reading = ""
    private var readingAt = 0L
    private var pageAt = 0L

    fun file(ctx: Context) = File(ctx.filesDir, "runlog.csv")

    /** The page's own reading at `at`: the Listen card's tier line and deviation line, as shown. */
    @Synchronized
    fun reading(text: String, at: Long) {
        reading = text
        readingAt = at
        pageAt = maxOf(pageAt, at)
    }

    @Synchronized
    fun add(ctx: Context, event: String, packetHex: String = "", note: String = "", at: Long = System.currentTimeMillis()) {
        if (event == "packet") pageAt = maxOf(pageAt, at)
        val power = ctx.getSystemService(PowerManager::class.java)
        val battery = ctx.getSystemService(BatteryManager::class.java)
        val now = System.currentTimeMillis()
        val row = listOf(
            Instant.ofEpochMilli(at).toString(),
            event,
            Variant.get(ctx),
            if (power.isInteractive) "on" else "off",
            if (ListenService.running) "running" else "stopped",
            if (power.isDeviceIdleMode) "idle" else "no",
            if (now - readingAt <= READING_MS) reading else "",
            packetHex,
            battery.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY).toString(),
            if (battery.isCharging) "yes" else "no",
            if (pageAt == 0L) "" else ((now - pageAt) / 1000).toString(),
            note,
        ).joinToString(",") { csv(it) }
        val f = file(ctx)
        if (!f.exists()) f.writeText(HEADER + "\n")
        f.appendText(row + "\n")
    }

    /** A CSV field, quoted when it holds a comma, a quote or a line break. */
    fun csv(s: String) = if (s.any { it == ',' || it == '"' || it == '\n' || it == '\r' }) "\"" + s.replace("\"", "\"\"") + "\"" else s

    /** The phone, its Android and its WebView, for the "open" row. */
    fun device() = "${Build.MANUFACTURER} ${Build.MODEL}; Android ${Build.VERSION.RELEASE} (API ${Build.VERSION.SDK_INT}); " +
        "WebView ${WebView.getCurrentWebViewPackage()?.versionName ?: "unknown"}"
}
