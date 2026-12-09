package com.pantheon.workspace.widgets;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.widget.RemoteViews;

import com.pantheon.workspace.R;

import org.json.JSONObject;

public class QuickCaptureWidgetProvider extends AppWidgetProvider {
    @Override
    public void onUpdate(Context context, AppWidgetManager mgr, int[] ids) {
        JSONObject snap = PantheonWidgetStore.readSnapshotJson(context);
        PantheonWidgetStore.ThemeStyle st = PantheonWidgetStore.resolveTheme(snap, 0xFF38BDF8);

        for (int id : ids) {
            RemoteViews rv = new RemoteViews(context.getPackageName(), R.layout.widget_quickcapture);
            PantheonWidgetStore.applyCardTheme(rv, R.id.w_qc_root, st);
            PantheonWidgetStore.applyPillBg(rv, R.id.w_qc_plus, st);
            rv.setTextColor(R.id.w_qc_hint, st.textSecondary);
            rv.setTextColor(R.id.w_qc_plus, st.accent);
            rv.setOnClickPendingIntent(R.id.w_qc_root, PantheonWidgetStore.createLaunchAppIntent(context));
            mgr.updateAppWidget(id, rv);
        }
    }
}
