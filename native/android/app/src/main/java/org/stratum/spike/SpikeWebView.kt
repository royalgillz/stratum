package org.stratum.spike

import android.content.Context
import android.util.AttributeSet
import android.view.View
import com.getcapacitor.CapacitorWebView

/**
 * Capacitor's WebView (res/layout/capacitor_bridge_layout_main.xml puts it in place of the stock one). In the "kept
 * reported visible" variant it never passes on that its window was hidden, meant to keep the page from being told it is
 * hidden so it does not pause, even with the screen off (not tested on a device). In the other variants it passes the
 * truth on.
 */
class SpikeWebView(context: Context, attrs: AttributeSet?) : CapacitorWebView(context, attrs) {
    override fun onWindowVisibilityChanged(visibility: Int) {
        super.onWindowVisibilityChanged(if (Variant.get(context) == Variant.VISIBLE) View.VISIBLE else visibility)
    }
}
