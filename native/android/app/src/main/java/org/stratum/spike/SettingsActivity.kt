package org.stratum.spike

import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.view.View
import android.widget.Button
import android.widget.LinearLayout
import android.widget.RadioButton
import android.widget.RadioGroup
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.FileProvider
import java.io.File
import java.time.LocalDateTime
import java.time.format.DateTimeFormatter

/** Spike settings, a launcher entry of its own: the tester picks the WebView variant here (default: as is) and shares
 *  or clears the run log. */
class SettingsActivity : AppCompatActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val dp = resources.displayMetrics.density
        val box = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding((16 * dp).toInt(), (16 * dp).toInt(), (16 * dp).toInt(), (16 * dp).toInt())
        }
        fun line(s: String) = box.addView(TextView(this).apply { text = s; textSize = 16f; setPadding(0, (8 * dp).toInt(), 0, (8 * dp).toInt()) })

        line("WebView variant for this run. Stop listening in STRATUM spike before you change it: the shell reads it at the next Start listening, and the run log writes it on every line.")
        val group = RadioGroup(this)
        for ((value, label) in VARIANTS) {
            group.addView(RadioButton(this).apply {
                id = View.generateViewId()
                tag = value
                text = label
                textSize = 16f
                minHeight = (48 * dp).toInt()
                isChecked = value == Variant.get(this@SettingsActivity)
            })
        }
        group.setOnCheckedChangeListener { g, id -> Variant.set(this, g.findViewById<View>(id).tag as String) }
        box.addView(group)

        line("Run log: one row a minute while listening, one per packet decoded, with the variant, the screen, the service, the page's reading and the battery. Share it as CSV after each step of the run sheet.")
        fun button(label: String, onTap: () -> Unit) = box.addView(Button(this).apply { text = label; minHeight = (48 * dp).toInt(); setOnClickListener { onTap() } })
        button("Share run log (CSV)") { share() }
        button("Clear run log") {
            AlertDialog.Builder(this)
                .setMessage("Delete the run log on this phone? Share it first if you need it.")
                .setPositiveButton("Delete") { _, _ -> RunLog.file(this).delete() }
                .setNegativeButton("Keep", null)
                .show()
        }
        setContentView(ScrollView(this).apply { fitsSystemWindows = true; addView(box) })
    }

    /** A dated copy of the run log through the share sheet (e-mail, Drive, a USB transfer app: the tester's choice). */
    private fun share() {
        val log = RunLog.file(this)
        if (!log.exists()) return Toast.makeText(this, "The run log is empty.", Toast.LENGTH_LONG).show()
        val stamp = LocalDateTime.now().format(DateTimeFormatter.ofPattern("yyyyMMdd-HHmm"))
        val copy = File(cacheDir, "stratum-spike-${Build.MODEL.replace(Regex("[^A-Za-z0-9]+"), "-")}-$stamp.csv")
        log.copyTo(copy, overwrite = true)
        val uri = FileProvider.getUriForFile(this, "$packageName.fileprovider", copy)
        val send = Intent(Intent.ACTION_SEND).setType("text/csv").putExtra(Intent.EXTRA_STREAM, uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        startActivity(Intent.createChooser(send, "Share run log"))
    }

    companion object {
        val VARIANTS = listOf(
            Variant.AS_IS to "As is (default): the WebView as Capacitor ships it. The page is meant to be told when it is hidden and to pause the hum, as in a browser (not tested on a device).",
            Variant.VISIBLE to "Kept reported visible: meant to keep the page from being told it is hidden, so it does not pause, even with the screen off (not tested on a device).",
            Variant.KEEPALIVE to "Audible keep-alive: while listening, the phone plays a near-silent 30 Hz tone (about -50 dBFS, below the fan and hum bands), meant to make the browser count the page as playing sound (not tested on a device). This is a sound you did not tap for: a test variant only, off unless you pick it here.",
        )
    }
}
