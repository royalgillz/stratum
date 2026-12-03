package org.stratum.spike

import android.content.Context

/** The WebView variant under test, picked by the tester in Spike settings and kept on this phone: as is (the default),
 *  kept reported visible, or audible keep-alive. */
object Variant {
    const val AS_IS = "as-is"
    const val VISIBLE = "visible"
    const val KEEPALIVE = "keepalive"

    private fun prefs(ctx: Context) = ctx.getSharedPreferences("spike", Context.MODE_PRIVATE)

    fun get(ctx: Context): String = prefs(ctx).getString("variant", AS_IS) ?: AS_IS

    fun set(ctx: Context, value: String) = prefs(ctx).edit().putString("variant", value).apply()
}
