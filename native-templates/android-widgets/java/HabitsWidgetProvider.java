package com.pantheon.workspace.widgets;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.widget.RemoteViews;

import com.pantheon.workspace.R;

import org.json.JSONArray;
import org.json.JSONObject;

public class HabitsWidgetProvider extends AppWidgetProvider {
    @Override
    public void onUpdate(Context context, AppWidgetManager mgr, int[] ids) {
        JSONObject snap = PantheonWidgetStore.readSnapshotJson(context);
        JSONObject theme = snap.optJSONObject("theme");
        int accent = PantheonWidgetStore.parseColorSafe(theme != null ? theme.optString("accent") : null, 0xFF10B981);

        JSONArray arr = snap.optJSONArray("habits");
        int total = arr != null ? Math.min(arr.length(), 4) : 0;
        int done = 0;
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < total; i++) {
            JSONObject h = arr.optJSONObject(i);
            if (h == null) continue;
            boolean ok = h.optBoolean("doneToday", false);
            if (ok) done++;
            if (sb.length() > 0) sb.append("  ·  ");
            sb.append(ok ? "✓ " : "○ ").append(h.optString("title", "Alışkanlık"));
        }

        String badge = total > 0 ? (done + "/" + total) : "0/0";
        String summary = sb.length() > 0 ? sb.toString() : "Henüz alışkanlık yok";

        for (int id : ids) {
            RemoteViews rv = new RemoteViews(context.getPackageName(), R.layout.widget_habits);
            rv.setTextViewText(R.id.w_hb_badge, badge);
            rv.setTextColor(R.id.w_hb_badge, accent);
            rv.setTextViewText(R.id.w_hb_list, summary);
            rv.setOnClickPendingIntent(R.id.w_hb_root, PantheonWidgetStore.createLaunchAppIntent(context));
            mgr.updateAppWidget(id, rv);
        }
    }
}
