package com.pantheon.workspace.widgets;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.widget.RemoteViews;

import com.pantheon.workspace.R;

import org.json.JSONArray;
import org.json.JSONObject;

public class CountdownWidgetProvider extends AppWidgetProvider {
    @Override
    public void onUpdate(Context context, AppWidgetManager mgr, int[] ids) {
        JSONObject snap = PantheonWidgetStore.readSnapshotJson(context);
        PantheonWidgetStore.ThemeStyle st = PantheonWidgetStore.resolveTheme(snap, 0xFF6366F1);

        String numTxt = "—";
        String unitTxt = "GERİ SAYIM";
        String titleTxt = "Henüz eklenmedi";
        JSONArray arr = snap.optJSONArray("countdowns");
        if (arr != null && arr.length() > 0) {
            JSONObject first = arr.optJSONObject(0);
            if (first != null) {
                int days = first.optInt("daysLeft", 0);
                numTxt = String.valueOf(Math.abs(days));
                unitTxt = days == 0 ? "BUGÜN" : (days > 0 ? "GÜN KALDI" : "GÜN GEÇTİ");
                titleTxt = first.optString("title", "Geri Sayım");
            }
        }

        for (int id : ids) {
            RemoteViews rv = new RemoteViews(context.getPackageName(), R.layout.widget_countdown);
            PantheonWidgetStore.applyCardTheme(rv, R.id.w_cd_root, st);
            rv.setTextColor(R.id.w_cd_kicker, st.textMuted);
            rv.setTextViewText(R.id.w_cd_num, numTxt);
            rv.setTextColor(R.id.w_cd_num, st.accent);
            rv.setTextViewText(R.id.w_cd_unit, unitTxt);
            rv.setTextColor(R.id.w_cd_unit, st.textSecondary);
            rv.setTextViewText(R.id.w_cd_title, titleTxt);
            rv.setTextColor(R.id.w_cd_title, st.textPrimary);
            rv.setOnClickPendingIntent(R.id.w_cd_root, PantheonWidgetStore.createLaunchAppIntent(context));
            mgr.updateAppWidget(id, rv);
        }
    }
}
