package com.pantheon.workspace.widgets;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.widget.RemoteViews;

import com.pantheon.workspace.R;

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

    public static final class ThemeStyle {
        public final String pack;
        public final boolean isLight;
        public final int bgResId;
        public final int pillBgResId;
        public final int textPrimary;
        public final int textSecondary;
        public final int textMuted;
        public final int dividerColor;
        public final int accent;

        public ThemeStyle(
            String pack,
            boolean isLight,
            int bgResId,
            int pillBgResId,
            int textPrimary,
            int textSecondary,
            int textMuted,
            int dividerColor,
            int accent
        ) {
            this.pack = pack;
            this.isLight = isLight;
            this.bgResId = bgResId;
            this.pillBgResId = pillBgResId;
            this.textPrimary = textPrimary;
            this.textSecondary = textSecondary;
            this.textMuted = textMuted;
            this.dividerColor = dividerColor;
            this.accent = accent;
        }
    }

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

    public static ThemeStyle resolveTheme(JSONObject snap, int defaultAccent) {
        JSONObject theme = snap != null ? snap.optJSONObject("theme") : null;
        String pack = theme != null ? theme.optString("pack", "apple-glass").trim().toLowerCase() : "apple-glass";
        boolean isLight = (theme != null && theme.optBoolean("isLight", false)) || "linear-arctic".equals(pack);

        if (isLight) {
            int acc = parseColorSafe(theme != null ? theme.optString("accent") : null, 0xFF4F46E5);
            return new ThemeStyle(
                "linear-arctic",
                true,
                R.drawable.widget_card_bg_arctic,
                R.drawable.widget_pill_bg_light,
                0xFF0F172A,
                0xFF334155,
                0xFF64748B,
                0x1A0F172A,
                acc
            );
        }
        if ("cyberpunk".equals(pack)) {
            int acc = parseColorSafe(theme != null ? theme.optString("accent") : null, 0xFFFF2A54);
            return new ThemeStyle(
                "cyberpunk",
                false,
                R.drawable.widget_card_bg_cyber,
                R.drawable.widget_pill_bg_cyber,
                0xFFF8FAFC,
                0xFFD4DEE8,
                0xFF94A3B8,
                0x33FF2A54,
                acc
            );
        }
        if ("linear-dark".equals(pack)) {
            int acc = parseColorSafe(theme != null ? theme.optString("accent") : null, 0xFF5E6AD2);
            return new ThemeStyle(
                "linear-dark",
                false,
                R.drawable.widget_card_bg_linear_dark,
                R.drawable.widget_pill_bg,
                0xFFF4F5F8,
                0xFFC7CDD9,
                0xFF8A90A2,
                0x1FFFFFFF,
                acc
            );
        }
        if ("apple-classic".equals(pack)) {
            int acc = parseColorSafe(theme != null ? theme.optString("accent") : null, 0xFF007AFF);
            return new ThemeStyle(
                "apple-classic",
                false,
                R.drawable.widget_card_bg_classic,
                R.drawable.widget_pill_bg,
                0xFFF5F5F7,
                0xFFD1D1D6,
                0xFF98989D,
                0x22FFFFFF,
                acc
            );
        }
        int acc = parseColorSafe(theme != null ? theme.optString("accent") : null, defaultAccent);
        return new ThemeStyle(
            "apple-glass",
            false,
            R.drawable.widget_card_bg,
            R.drawable.widget_pill_bg,
            0xFFF8FAFC,
            0xE2F8FAFC,
            0x99F8FAFC,
            0x1FFFFFFF,
            acc
        );
    }

    public static void applyCardTheme(RemoteViews rv, int rootId, ThemeStyle st) {
        if (rv == null || st == null) return;
        rv.setInt(rootId, "setBackgroundResource", st.bgResId);
    }

    public static void applyPillBg(RemoteViews rv, int viewId, ThemeStyle st) {
        if (rv == null || st == null) return;
        rv.setInt(viewId, "setBackgroundResource", st.pillBgResId);
    }

    public static void applyDividerColor(RemoteViews rv, int divId, ThemeStyle st) {
        if (rv == null || st == null) return;
        rv.setInt(divId, "setBackgroundColor", st.dividerColor);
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
