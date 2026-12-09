package com.pantheon.workspace.widgets;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.widget.RemoteViews;

import com.pantheon.workspace.R;

import org.json.JSONObject;

public class StickyWidgetProvider extends AppWidgetProvider {
    @Override
    public void onUpdate(Context context, AppWidgetManager mgr, int[] ids) {
        JSONObject snap = PantheonWidgetStore.readSnapshotJson(context);
        JSONObject sticky = snap.optJSONObject("stickyNote");
        JSONObject pinned = snap.optJSONObject("pinnedNote");
        PantheonWidgetStore.ThemeStyle st = PantheonWidgetStore.resolveTheme(snap, 0xFF0A84FF);

        String titleTxt = "Yapışkan Not";
        String bodyTxt = "Kilitli olmayan not eklenmedi.";
        if (sticky != null) {
            titleTxt = sticky.optString("title", "Yapışkan Not");
            bodyTxt = sticky.optString("text", "");
        } else if (pinned != null) {
            titleTxt = pinned.optString("title", "Not");
            bodyTxt = pinned.optString("preview", "");
        }

        for (int id : ids) {
            RemoteViews rv = new RemoteViews(context.getPackageName(), R.layout.widget_sticky);
            PantheonWidgetStore.applyCardTheme(rv, R.id.w_st_root, st);
            PantheonWidgetStore.applyDividerColor(rv, R.id.w_st_div, st);
            rv.setTextViewText(R.id.w_st_title, titleTxt);
            rv.setTextColor(R.id.w_st_title, st.textPrimary);
            rv.setTextViewText(R.id.w_st_body, bodyTxt.isEmpty() ? "İçerik boş…" : bodyTxt);
            rv.setTextColor(R.id.w_st_body, bodyTxt.isEmpty() ? st.textMuted : st.textSecondary);
            rv.setOnClickPendingIntent(R.id.w_st_root, PantheonWidgetStore.createLaunchAppIntent(context));
            mgr.updateAppWidget(id, rv);
        }
    }
}
