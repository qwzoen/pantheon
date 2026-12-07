package com.pantheon.workspace.widgets

import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

/**
 * Capacitor JS -> Android Ana Ekran Widget Köprü Eklentisi (Altyapı)
 * - js/27-os-widgets-bridge.js tarafından çağrılır.
 * - İleride eklenecek AppWidgetProvider'lar PROVIDER_CLASSES listesine eklenerek otomatik yenilenir.
 */
@CapacitorPlugin(name = "PantheonWidgetBridge")
class PantheonWidgetBridgePlugin : Plugin() {

    companion object {
        /** Yeni Android ana ekran widget'ları eklendikçe buraya kaydedilir. */
        val PROVIDER_CLASSES: MutableList<Class<*>> = mutableListOf()
    }

    @PluginMethod
    fun saveSnapshot(call: PluginCall) {
        val json = call.getString("payloadJson") ?: "{}"
        PantheonWidgetStore.saveSnapshot(context, json)
        if (PROVIDER_CLASSES.isNotEmpty()) {
            PantheonWidgetStore.notifyProviders(context, PROVIDER_CLASSES)
        }
        val ret = JSObject()
        ret.put("ok", true)
        call.resolve(ret)
    }

    @PluginMethod
    fun readSnapshot(call: PluginCall) {
        val ret = JSObject()
        ret.put("payloadJson", PantheonWidgetStore.readSnapshot(context))
        call.resolve(ret)
    }
}
