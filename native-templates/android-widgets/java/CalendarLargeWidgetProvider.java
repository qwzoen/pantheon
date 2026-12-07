package com.pantheon.workspace.widgets;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.widget.RemoteViews;

import com.pantheon.workspace.R;

import org.json.JSONArray;
import org.json.JSONObject;

public class CalendarLargeWidgetProvider extends AppWidgetProvider {
    @Override
    public void onUpdate(Context context, AppWidgetManager mgr, int[] ids) {
        JSONObject snap = PantheonWidgetStore.readSnapshotJson(context);
        JSONObject cm = snap.optJSONObject("calendarMonth");
        JSONObject today = snap.optJSONObject("today");
        JSONObject theme = snap.optJSONObject("theme");
        int accent = PantheonWidgetStore.parseColorSafe(theme != null ? theme.optString("accent") : null, 0xFF0A84FF);

        String monthLbl = cm != null ? cm.optString("monthLabel", "Takvim") : "Takvim";
        String dayNum = cm != null ? String.valueOf(cm.optInt("todayDate", 1)) : "1";
        String weekday = cm != null ? cm.optString("todayWeekday", "BUGÜN") : "BUGÜN";
        JSONArray tasks = today != null ? today.optJSONArray("tasks") : null;
        int cnt = tasks != null ? tasks.length() : 0;

        StringBuilder lines = new StringBuilder();
        for (int i = 0; i < Math.min(cnt, 5); i++) {
            JSONObject t = tasks.optJSONObject(i);
            if (t == null) continue;
            if (lines.length() > 0) lines.append("\n");
            lines.append(t.optBoolean("done", false) ? "✓ " : "○ ").append(t.optString("text", ""));
        }

        for (int id : ids) {
            RemoteViews rv = new RemoteViews(context.getPackageName(), R.layout.widget_calendar_lg);
            rv.setTextViewText(R.id.w_clg_month, monthLbl);
            rv.setTextViewText(R.id.w_clg_day, dayNum);
            rv.setTextColor(R.id.w_clg_day, accent);
            rv.setTextViewText(R.id.w_clg_dow, weekday + " · " + cnt + " not");
            rv.setTextViewText(R.id.w_clg_list, lines.length() > 0 ? lines.toString() : "Bugün için not yok.\nDokunup yeni not ekle…");
            rv.setOnClickPendingIntent(R.id.w_clg_root, PantheonWidgetStore.createLaunchAppIntent(context));
            mgr.updateAppWidget(id, rv);
        }
    }
}
