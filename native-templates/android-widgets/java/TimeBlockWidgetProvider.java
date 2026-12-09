package com.pantheon.workspace.widgets;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.widget.RemoteViews;

import com.pantheon.workspace.R;

import org.json.JSONObject;

public class TimeBlockWidgetProvider extends AppWidgetProvider {
    @Override
    public void onUpdate(Context context, AppWidgetManager mgr, int[] ids) {
        JSONObject snap = PantheonWidgetStore.readSnapshotJson(context);
        JSONObject tb = snap.optJSONObject("timeBlockNow");
        PantheonWidgetStore.ThemeStyle st = PantheonWidgetStore.resolveTheme(snap, 0xFF6366F1);

        String nameTxt = "Aktif blok yok";
        String leftTxt = "24 Saat";
        String nextTxt = "";
        int pct = 0;
        int col = st.accent;

        if (tb != null) {
            nameTxt = tb.optString("label", "Blok");
            int m = Math.max(0, tb.optInt("leftMin", 0));
            int h = m / 60;
            int r = m % 60;
            leftTxt = (h > 0 && r > 0) ? (h + "s " + r + "dk kaldı") : (h > 0 ? (h + " saat kaldı") : (r + " dk kaldı"));
            pct = Math.max(0, Math.min(100, tb.optInt("progressPct", 0)));
            String nextLbl = tb.optString("nextLabel", "");
            nextTxt = nextLbl.isEmpty() ? "" : ("Sıradaki: " + nextLbl);
            col = PantheonWidgetStore.parseColorSafe(tb.optString("color"), st.accent);
        }

        for (int id : ids) {
            RemoteViews rv = new RemoteViews(context.getPackageName(), R.layout.widget_timeblock);
            PantheonWidgetStore.applyCardTheme(rv, R.id.w_tb_root, st);
            PantheonWidgetStore.applyPillBg(rv, R.id.w_tb_left, st);
            rv.setTextColor(R.id.w_tb_kicker, st.textMuted);
            rv.setTextViewText(R.id.w_tb_name, nameTxt);
            rv.setTextColor(R.id.w_tb_name, st.textPrimary);
            rv.setTextViewText(R.id.w_tb_left, leftTxt);
            rv.setTextColor(R.id.w_tb_left, col);
            rv.setProgressBar(R.id.w_tb_prog, 100, pct, false);
            rv.setTextViewText(R.id.w_tb_next, nextTxt);
            rv.setTextColor(R.id.w_tb_next, st.textSecondary);
            rv.setOnClickPendingIntent(R.id.w_tb_root, PantheonWidgetStore.createLaunchAppIntent(context));
            mgr.updateAppWidget(id, rv);
        }
    }
}
