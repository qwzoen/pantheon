package com.pantheon.workspace.widgets

import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent

/**
 * Pantheon Android Ana Ekran Widget Deposu (Altyapı)
 * - Web katmanından (js/27-os-widgets-bridge.js) gelen kompakt JSON özetini
 *   SharedPreferences içinde saklar.
 * - İleride eklenecek her AppWidgetProvider bu sınıftan son veriyi anında okur.
 */
object PantheonWidgetStore {
    private const val PREF_NAME = "pantheon_os_widgets_v1"
    private const val KEY_SNAPSHOT = "snapshot_json"
    private const val KEY_UPDATED_AT = "updated_at_ms"

    fun saveSnapshot(context: Context, payloadJson: String) {
        val prefs = context.getSharedPreferences(PREF_NAME, Context.MODE_PRIVATE)
        prefs.edit()
            .putString(KEY_SNAPSHOT, payloadJson)
            .putLong(KEY_UPDATED_AT, System.currentTimeMillis())
            .apply()
    }

    fun readSnapshot(context: Context): String {
        val prefs = context.getSharedPreferences(PREF_NAME, Context.MODE_PRIVATE)
        return prefs.getString(KEY_SNAPSHOT, "{}") ?: "{}"
    }

    /** Kayıtlı tüm AppWidgetProvider sınıflarına anında yenileme yayını gönderir. */
    fun notifyProviders(context: Context, providerClasses: List<Class<*>>) {
        val mgr = AppWidgetManager.getInstance(context)
        for (cls in providerClasses) {
            val ids = mgr.getAppWidgetIds(ComponentName(context, cls))
            if (ids.isNotEmpty()) {
                val intent = Intent(context, cls).apply {
                    action = AppWidgetManager.ACTION_APPWIDGET_UPDATE
                    putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, ids)
                }
                context.sendBroadcast(intent)
            }
        }
    }
}
