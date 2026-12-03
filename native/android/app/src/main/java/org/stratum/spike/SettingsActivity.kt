package org.stratum.spike

import android.os.Bundle
import android.view.View
import android.widget.LinearLayout
import android.widget.RadioButton
import android.widget.RadioGroup
import android.widget.ScrollView
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity

/** Spike settings, a launcher entry of its own: the tester picks the WebView variant here (default: as is). */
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
        setContentView(ScrollView(this).apply { fitsSystemWindows = true; addView(box) })
    }

    companion object {
        val VARIANTS = listOf(
            Variant.AS_IS to "As is (default): the WebView as Capacitor ships it. The page is told when it is hidden and pauses the hum, as in a browser.",
            Variant.VISIBLE to "Kept reported visible: the page is never told it is hidden, so it never pauses, even with the screen off.",
            Variant.KEEPALIVE to "Audible keep-alive: while listening, the phone plays a near-silent 30 Hz tone (about -50 dBFS, below the fan and hum bands) so the browser counts the page as playing sound. This is a sound you did not tap for: a test variant only, off unless you pick it here.",
        )
    }
}
