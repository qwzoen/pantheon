package com.pantheon.workspace.widgets;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;

import org.json.JSONObject;

public final class PantheonWidgetStore {
    private static final String PREF_NAME = "pantheon_os_widgets_v1";
    private static final String KEY_SNAPSHOT = "snapshot_json";

    public static final Class<?>[] PROVIDERS = new Class<?>[]{
        CountdownWidgetProvider.class,
        StickyWidgetProvider.class,
        HabitsWidgetProvider.class,
        TimeBlockWidgetProvider.class,
        CalendarWidgetProvider.class,
        CalendarLargeWidgetProvider.class,
        QuickCaptureWidgetProvider.class
    };

    private PantheonWidgetStore() {}

    public static void saveSnapshot(Context context, String payloadJson) {
        SharedPreferences prefs = context.getSharedPreferences(PREF_NAME, Context.MODE_PRIVATE);
        prefs.edit().putString(KEY_SNAPSHOT, payloadJson != null ? payloadJson : "{}").apply();
    }

    public static JSONObject readSnapshotJson(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(PREF_NAME, Context.MODE_PRIVATE);
        String raw = prefs.getString(KEY_SNAPSHOT, "{}");
        try {
            return new JSONObject(raw != null ? raw : "{}");
        } catch (Exception e) {
            return new JSONObject();
        }
    }

    public static int parseColorSafe(String hex, int fallback) {
        if (hex == null) return fallback;
        String s = hex.trim();
        if (!s.startsWith("#")) return fallback;
        try {
            return Color.parseColor(s);
        } catch (Exception e) {
            return fallback;
        }
    }

    public static PendingIntent createLaunchAppIntent(Context context) {
        Intent launch = context.getPackageManager().getLaunchIntentForPackage(context.getPackageName());
        if (launch == null) launch = new Intent();
        launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        return PendingIntent.getActivity(
            context, 0, launch,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }

    public static void refreshAllProviders(Context context) {
        AppWidgetManager mgr = AppWidgetManager.getInstance(context);
        for (Class<?> cls : PROVIDERS) {
            int[] ids = mgr.getAppWidgetIds(new ComponentName(context, cls));
            if (ids != null && ids.length > 0) {
                Intent intent = new Intent(context, cls);
                intent.setAction(AppWidgetManager.ACTION_APPWIDGET_UPDATE);
                intent.putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, ids);
                context.sendBroadcast(intent);
            }
        }
    }
}
