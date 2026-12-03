package org.stratum.spike

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.PowerManager
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback

/**
 * The page's way into the shell, called by bridge.ts (window.Capacitor.nativePromise('Stratum', method, options)):
 * state, start, stop, notify, cancel, requestNotifications and report (the run log). Events to the page: "state" when the app comes back on
 * screen, "stopRequested" when Stop is tapped in the listening notice. Part of the app module, no extra package.
 */
@CapacitorPlugin(
    name = "Stratum",
    permissions = [Permission(strings = [Manifest.permission.POST_NOTIFICATIONS], alias = "notifications")],
)
class StratumPlugin : Plugin() {
    private var visible = false // the activity is on screen: between its onStart and onStop

    override fun load() {
        instance = this
        val alerts = NotificationChannel(ALERTS, "Alerts", NotificationManager.IMPORTANCE_HIGH)
        alerts.setSound(null, null) // a notice buzzes; it never plays a sound the user did not choose
        alerts.enableVibration(true)
        manager().createNotificationChannel(alerts)
        RunLog.add(context, "open", note = RunLog.device())
    }

    override fun handleOnStart() { visible = true }
    override fun handleOnStop() { visible = false }
    override fun handleOnResume() { notifyListeners("state", snapshot()) } // the variant may have changed in Spike settings

    /** The page dies with the activity (Back finishes it on Android 11 and older), so nothing listens any more. */
    override fun handleOnDestroy() {
        RunLog.add(context, "close")
        context.stopService(Intent(context, ListenService::class.java))
        if (instance === this) instance = null
    }

    /** For ListenService: tells the page an event with no data. */
    fun tell(event: String) = notifyListeners(event, JSObject())

    /** { variant, notifications: granted | denied | prompt, running, error }. */
    @PluginMethod
    fun state(call: PluginCall) = call.resolve(snapshot())

    /** From the Listen tap, once the page listens: asks for notices on Android 13 and later (the answer does not
     *  matter: without it the listening notice shows only in the task manager), then starts ListenService. */
    @PluginMethod
    fun start(call: PluginCall) {
        if (Build.VERSION.SDK_INT >= 33 && !notificationsOn()) requestPermissionForAlias("notifications", call, "startAfterAsking")
        else startAfterAsking(call)
    }

    @PermissionCallback
    private fun startAfterAsking(call: PluginCall) {
        // A microphone service needs the microphone permission first (the WebView's own request, at the page's Start).
        if (ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            return call.reject("The microphone permission is not granted.")
        }
        try {
            ContextCompat.startForegroundService(context, Intent(context, ListenService::class.java))
        } catch (e: Exception) { // refused from the background (Android 12 and later)
            return call.reject(e.toString())
        }
        call.resolve(snapshot())
    }

    @PluginMethod
    fun stop(call: PluginCall) {
        context.stopService(Intent(context, ListenService::class.java))
        call.resolve()
    }

    /** { kind, title, body }: a notice for an alert the page raised, posted only while the app is off screen (screen
     *  off or another app in front); on screen the page's own banner shows it. One notice per kind, the newest. Not
     *  posted, and logged so, when Android would drop it: notices denied or off for the app, or the Alerts channel off. */
    @PluginMethod
    fun notify(call: PluginCall) {
        val kind = call.getString("kind") ?: "notice"
        val body = call.getString("body") ?: ""
        val why = when {
            visible && context.getSystemService(PowerManager::class.java).isInteractive -> "app on screen"
            !notificationsOn() || manager().getNotificationChannel(ALERTS)?.importance == NotificationManager.IMPORTANCE_NONE -> "notices off"
            else -> null
        }
        val posted = why == null
        if (posted) {
            val open = PendingIntent.getActivity(context, 0, Intent(context, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
            manager().notify(kind, ALERT_ID, NotificationCompat.Builder(context, ALERTS)
                .setSmallIcon(android.R.drawable.stat_sys_warning)
                .setContentTitle(call.getString("title") ?: "STRATUM")
                .setContentText(body)
                .setStyle(NotificationCompat.BigTextStyle().bigText(body))
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setContentIntent(open)
                .setAutoCancel(true)
                .build())
        }
        RunLog.add(context, "notice", note = "$kind ${if (posted) "posted" else "not posted: $why"}")
        call.resolve(JSObject().put("posted", posted))
    }

    /** { reading?, packet?, at }: the page's Listen reading as shown, or the hex of a packet its modem decoded, at `at`
     *  (Unix ms), for the run log. */
    @PluginMethod
    fun report(call: PluginCall) {
        val at = call.getLong("at") ?: System.currentTimeMillis()
        call.getString("reading")?.let { RunLog.reading(it, at) }
        call.getString("packet")?.let { RunLog.add(context, "packet", packetHex = it, at = at) }
        call.resolve()
    }

    /** { kind }: takes that notice down (the page listens again, or the user is back). */
    @PluginMethod
    fun cancel(call: PluginCall) {
        manager().cancel(call.getString("kind") ?: "notice", ALERT_ID)
        call.resolve()
    }

    /** For the page's own notice switch (Settings, When listening stops): asks on Android 13 and later. */
    @PluginMethod
    fun requestNotifications(call: PluginCall) {
        if (Build.VERSION.SDK_INT >= 33 && !notificationsOn()) requestPermissionForAlias("notifications", call, "answered")
        else answered(call)
    }

    @PermissionCallback
    private fun answered(call: PluginCall) = call.resolve(snapshot())

    private fun manager() = context.getSystemService(NotificationManager::class.java)

    private fun notificationsOn() = manager().areNotificationsEnabled()

    private fun snapshot() = JSObject()
        .put("variant", Variant.get(context))
        .put("notifications", if (notificationsOn()) "granted" else if (Build.VERSION.SDK_INT >= 33) "prompt" else "denied")
        .put("running", ListenService.running)
        .put("error", ListenService.error ?: "")

    companion object {
        const val ALERTS = "alerts"
        const val ALERT_ID = 2

        @Volatile var instance: StratumPlugin? = null
    }
}
