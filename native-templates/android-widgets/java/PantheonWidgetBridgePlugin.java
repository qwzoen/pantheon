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
}
