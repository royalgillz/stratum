package org.stratum.spike

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat

/**
 * A foreground service of type microphone: while it runs, the app counts as in use, so Android does not silence the
 * WebView's microphone when the screen goes off. It opens no microphone itself; the page's own getUserMedia does.
 * Started only from the Listen tap (bridge.ts calls StratumPlugin.start while the app is on screen, as Android 14
 * requires), stopped by Stop in the app or by Stop in its notice, and when the page that listens is gone: the app's
 * screen destroyed (StratumPlugin), the task swiped away (stopWithTask) or the page reloaded (bridge.ts).
 */
class ListenService : Service() {
    private val handler = Handler(Looper.getMainLooper())

    /** A run log row a minute; a late or missing row is itself a finding (the phone slept or the process died). */
    private val tick = object : Runnable {
        override fun run() {
            RunLog.add(this@ListenService, "tick")
            handler.postDelayed(this, TICK_MS)
        }
    }
    private val screen = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) =
            RunLog.add(context, if (intent.action == Intent.ACTION_SCREEN_ON) "screen-on" else "screen-off")
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            RunLog.add(this, "stop-tapped")
            StratumPlugin.instance?.tell("stopRequested") // the page stops listening too (bridge.ts)
            stopSelf()
            return START_NOT_STICKY
        }
        val type = if (Build.VERSION.SDK_INT >= 30) ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE else 0
        try {
            ServiceCompat.startForeground(this, NOTICE_ID, notice(), type)
        } catch (e: Exception) { // Android 14 refuses a microphone service without the permission or from the background
            error = e.toString()
            RunLog.add(this, "service-error", note = e.toString())
            stopSelf()
            return START_NOT_STICKY
        }
        error = null
        if (!running) {
            running = true
            ContextCompat.registerReceiver(
                this, screen, IntentFilter(Intent.ACTION_SCREEN_ON).apply { addAction(Intent.ACTION_SCREEN_OFF) },
                ContextCompat.RECEIVER_NOT_EXPORTED,
            )
            handler.postDelayed(tick, TICK_MS)
            RunLog.add(this, "service-start")
        }
        return START_NOT_STICKY // after a kill Android may not start a microphone service again by itself
    }

    override fun onDestroy() {
        if (running) {
            running = false
            handler.removeCallbacks(tick)
            unregisterReceiver(screen)
            RunLog.add(this, "service-stop")
        }
        super.onDestroy()
    }

    /** "STRATUM is listening", with Stop. Low importance: no sound, no buzz. */
    private fun notice(): Notification {
        getSystemService(NotificationManager::class.java)
            .createNotificationChannel(NotificationChannel(CHANNEL, "Listening", NotificationManager.IMPORTANCE_LOW))
        val open = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
        val stop = PendingIntent.getService(
            this, 1, Intent(this, ListenService::class.java).setAction(ACTION_STOP), PendingIntent.FLAG_IMMUTABLE,
        )
        return NotificationCompat.Builder(this, CHANNEL)
            .setSmallIcon(android.R.drawable.ic_btn_speak_now)
            .setContentTitle("STRATUM is listening")
            .setContentText("Spike variant: ${Variant.get(this)}. Sound is analysed on this phone, never recorded or sent.")
            .setOngoing(true)
            .setContentIntent(open)
            .addAction(0, "Stop", stop)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .build()
    }

    companion object {
        const val ACTION_STOP = "org.stratum.spike.STOP"
        const val CHANNEL = "listening"
        const val NOTICE_ID = 1
        const val TICK_MS = 60_000L

        @Volatile var running = false

        /** Why the last start failed, for the page (StratumPlugin.state). */
        @Volatile var error: String? = null
    }
}
