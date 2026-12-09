package com.pantheon.workspace.widgets;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "PantheonWidgetBridge")
public class PantheonWidgetBridgePlugin extends Plugin {
    @PluginMethod
    public void saveSnapshot(PluginCall call) {
        String json = call.getString("payloadJson", "{}");
        PantheonWidgetStore.saveSnapshot(getContext(), json);
        PantheonWidgetStore.refreshAllProviders(getContext());
        JSObject ret = new JSObject();
        ret.put("ok", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void triggerAlert(PluginCall call) {
        boolean sound = Boolean.TRUE.equals(call.getBoolean("sound", false));
        boolean vibrate = Boolean.TRUE.equals(call.getBoolean("vibrate", true));
        PantheonReminderReceiver.triggerAlert(getContext(), sound, vibrate);
        JSObject ret = new JSObject();
        ret.put("ok", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void showNotification(PluginCall call) {
        int id = call.getInt("id", (int) (System.currentTimeMillis() % 2000000000));
        String title = call.getString("title", "Pantheon");
        String body = call.getString("body", "");
        boolean sound = Boolean.TRUE.equals(call.getBoolean("sound", false));
        boolean vibrate = Boolean.TRUE.equals(call.getBoolean("vibrate", true));
        String dedupeKey = call.getString("dedupeKey", "");
        PantheonReminderReceiver.showNotification(getContext(), id, title, body, sound, vibrate, dedupeKey);
        JSObject ret = new JSObject();
        ret.put("ok", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void syncReminders(PluginCall call) {
        String itemsJson = call.getString("itemsJson", "[]");
        boolean sound = Boolean.TRUE.equals(call.getBoolean("sound", false));
        boolean vibrate = Boolean.TRUE.equals(call.getBoolean("vibrate", true));
        int count = PantheonReminderReceiver.syncScheduledAlarms(getContext(), itemsJson, sound, vibrate);
        JSObject ret = new JSObject();
        ret.put("ok", true);
        ret.put("count", count);
        call.resolve(ret);
    }

    @PluginMethod
    public void markReminderHandled(PluginCall call) {
        String dedupeKey = call.getString("dedupeKey", "");
        PantheonReminderReceiver.markReminderHandled(getContext(), dedupeKey);
        JSObject ret = new JSObject();
        ret.put("ok", true);
        call.resolve(ret);
    }
}
