package com.pantheon.workspace.widgets;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.media.AudioAttributes;
import android.media.MediaPlayer;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.os.VibrationAttributes;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;

import com.pantheon.workspace.R;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.Map;
import java.util.concurrent.atomic.AtomicBoolean;

public class PantheonReminderReceiver extends BroadcastReceiver {
    public static final String ACTION_FIRE = "com.pantheon.workspace.ACTION_FIRE_REMINDER";
    public static final String CHANNEL_VISUAL = "pantheon_alerts_visual_v3";
    private static final String PREFS = "pantheon_notif_prefs_v1";
    private static final String KEY_ITEMS = "scheduled_items_json";
    private static final String KEY_SOUND = "pref_sound";
    private static final String KEY_VIBRATE = "pref_vibrate";
    private static final int BASE_REQ_CODE = 41000;
    private static final int MAX_SLOTS = 40;

    @Override
    public void onReceive(Context context, Intent intent) {
        if (context == null || intent == null) return;
        String action = intent.getAction();
        if (Intent.ACTION_BOOT_COMPLETED.equals(action) || Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)) {
            rescheduleFromPrefs(context);
            return;
        }
        if (ACTION_FIRE.equals(action)) {
            SharedPreferences sp = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            int id = intent.getIntExtra("id", (int) (System.currentTimeMillis() % 2000000000));
            String title = intent.getStringExtra("title");
            String body = intent.getStringExtra("body");
            String kind = intent.getStringExtra("kind");
            String dedupeKey = intent.getStringExtra("dedupeKey");
            boolean isClock = "clock".equals(kind);
            boolean soundEnabled = isClock
                    ? intent.getBooleanExtra("sound", true)
                    : (intent.hasExtra("sound") ? intent.getBooleanExtra("sound", false) : sp.getBoolean(KEY_SOUND, false));
            boolean vibrateEnabled = isClock
                    ? intent.getBooleanExtra("vibrate", true)
                    : (intent.hasExtra("vibrate") ? intent.getBooleanExtra("vibrate", true) : sp.getBoolean(KEY_VIBRATE, true));
            showNotification(context, id, title, body, soundEnabled, vibrateEnabled, dedupeKey);
        }
    }

    public static void markReminderHandled(Context context, String dedupeKey) {
        if (context == null || dedupeKey == null || dedupeKey.isEmpty()) return;
        SharedPreferences sp = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        SharedPreferences.Editor ed = sp.edit();
        long now = System.currentTimeMillis();
        Map<String, ?> all = sp.getAll();
        if (all != null && all.size() > 60) {
            for (Map.Entry<String, ?> entry : all.entrySet()) {
                String k = entry.getKey();
                if (k != null && k.startsWith("fired_") && entry.getValue() instanceof Long) {
                    long ts = (Long) entry.getValue();
                    if ((now - ts) > 86400000L) {
                        ed.remove(k);
                    }
                }
            }
        }
        ed.putLong("fired_" + dedupeKey, now).apply();
    }

    private static boolean wasRecentlyHandled(Context context, String dedupeKey) {
        if (context == null || dedupeKey == null || dedupeKey.isEmpty()) return false;
        SharedPreferences sp = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        long prev = sp.getLong("fired_" + dedupeKey, 0L);
        return prev > 0L && (System.currentTimeMillis() - prev) < 12000L;
    }

    public static void ensureVisualChannel(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        if (nm.getNotificationChannel(CHANNEL_VISUAL) != null) return;
        NotificationChannel ch = new NotificationChannel(
                CHANNEL_VISUAL,
                "Pantheon Hatırlatıcılar",
                NotificationManager.IMPORTANCE_HIGH
        );
        ch.setDescription("Pantheon uygulama içi ses ve titreşim ayarlarına göre çalışan bildirimler");
        // Kanal seviyesi ses/titreşim kapalı: telefonun sessiz/sesli modundan bağımsız olarak Pantheon yönetir
        ch.setSound(null, null);
        ch.enableVibration(false);
        ch.enableLights(true);
        ch.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        nm.createNotificationChannel(ch);
    }

    @SuppressWarnings("deprecation")
    public static void triggerAlert(Context context, boolean soundEnabled, boolean vibrateEnabled) {
        if (context == null) return;

        // 1. Titreşim: USAGE_ALARM ile telefon sessiz moddayken bile çalışır
        if (vibrateEnabled) {
            try {
                Vibrator vibrator = null;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    VibratorManager vm = (VibratorManager) context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE);
                    if (vm != null) vibrator = vm.getDefaultVibrator();
                } else {
                    vibrator = (Vibrator) context.getSystemService(Context.VIBRATOR_SERVICE);
                }
                if (vibrator != null && vibrator.hasVibrator()) {
                    long[] pattern = new long[]{0, 260, 110, 320};
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                        VibrationEffect eff = VibrationEffect.createWaveform(pattern, -1);
                        VibrationAttributes attrs = new VibrationAttributes.Builder()
                                .setUsage(VibrationAttributes.USAGE_ALARM)
                                .build();
                        vibrator.vibrate(eff, attrs);
                    } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                        VibrationEffect eff = VibrationEffect.createWaveform(pattern, -1);
                        AudioAttributes attrs = new AudioAttributes.Builder()
                                .setUsage(AudioAttributes.USAGE_ALARM)
                                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                                .build();
                        vibrator.vibrate(eff, attrs);
                    } else {
                        AudioAttributes attrs = new AudioAttributes.Builder()
                                .setUsage(AudioAttributes.USAGE_ALARM)
                                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                                .build();
                        vibrator.vibrate(pattern, -1, attrs);
                    }
                }
            } catch (Exception ignored) {
            }
        }

        // 2. Bildirim sesi: USAGE_ALARM kanalıyla telefon sessiz/titreşim modundayken bile çalar; kapalıysa asla çalmaz
        if (soundEnabled) {
            PowerManager.WakeLock wakeLock = null;
            try {
                PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
                if (pm != null) {
                    wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "pantheon:alarm");
                    wakeLock.setReferenceCounted(false);
                    wakeLock.acquire(5000L);
                }
            } catch (Exception ignored) {
            }
            final PowerManager.WakeLock wlRef = wakeLock;
            try {
                Uri uri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
                if (uri == null) uri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM);
                if (uri != null) {
                    final MediaPlayer mp = new MediaPlayer();
                    final AtomicBoolean mpReleased = new AtomicBoolean(false);
                    final Runnable safeRelease = () -> {
                        if (mpReleased.compareAndSet(false, true)) {
                            try { mp.release(); } catch (Exception ignored) {}
                            try { if (wlRef != null && wlRef.isHeld()) wlRef.release(); } catch (Exception ignored) {}
                        }
                    };
                    AudioAttributes attrs = new AudioAttributes.Builder()
                            .setUsage(AudioAttributes.USAGE_ALARM)
                            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                            .build();
                    mp.setAudioAttributes(attrs);
                    mp.setDataSource(context.getApplicationContext(), uri);
                    mp.setLooping(false);
                    mp.setOnCompletionListener(player -> safeRelease.run());
                    mp.setOnErrorListener((player, what, extra) -> {
                        safeRelease.run();
                        return true;
                    });
                    mp.prepare();
                    mp.start();
                    new Handler(Looper.getMainLooper()).postDelayed(() -> {
                        if (!mpReleased.get()) {
                            try {
                                if (mp.isPlaying()) mp.stop();
                            } catch (Exception ignored) {
                            }
                            safeRelease.run();
                        }
                    }, 4000L);
                } else {
                    try { if (wlRef != null && wlRef.isHeld()) wlRef.release(); } catch (Exception ignored) {}
                }
            } catch (Exception ignored) {
                try { if (wlRef != null && wlRef.isHeld()) wlRef.release(); } catch (Exception ignored2) {}
            }
        }
    }

    public static void showNotification(
            Context context,
            int id,
            String title,
            String body,
            boolean soundEnabled,
            boolean vibrateEnabled,
            String dedupeKey
    ) {
        if (context == null) return;
        if (dedupeKey != null && !dedupeKey.isEmpty()) {
            if (wasRecentlyHandled(context, dedupeKey)) return;
            markReminderHandled(context, dedupeKey);
        }
        ensureVisualChannel(context);

        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) {
            Intent launch = context.getPackageManager().getLaunchIntentForPackage(context.getPackageName());
            PendingIntent tapPi = null;
            if (launch != null) {
                launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
                int piFlags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M ? PendingIntent.FLAG_IMMUTABLE : 0);
                tapPi = PendingIntent.getActivity(context, Math.abs(id % 50000) + 1000, launch, piFlags);
            }

            Notification.Builder b = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                    ? new Notification.Builder(context, CHANNEL_VISUAL)
                    : new Notification.Builder(context);

            b.setSmallIcon(R.drawable.ic_stat_pantheon)
                    .setContentTitle(title != null && !title.isEmpty() ? title : "Pantheon")
                    .setContentText(body != null ? body : "")
                    .setStyle(new Notification.BigTextStyle().bigText(body != null ? body : ""))
                    .setAutoCancel(true)
                    .setCategory(Notification.CATEGORY_REMINDER)
                    .setVisibility(Notification.VISIBILITY_PUBLIC);

            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
                b.setPriority(Notification.PRIORITY_HIGH);
                b.setSound(null);
                b.setVibrate(new long[]{0});
            }
            if (tapPi != null) b.setContentIntent(tapPi);

            try {
                nm.notify(id, b.build());
            } catch (SecurityException ignored) {
            }
        }

        triggerAlert(context, soundEnabled, vibrateEnabled);
    }

    public static int syncScheduledAlarms(Context context, String itemsJson, boolean defaultSound, boolean defaultVibrate) {
        if (context == null) return 0;
        SharedPreferences sp = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        sp.edit()
                .putString(KEY_ITEMS, itemsJson != null ? itemsJson : "[]")
                .putBoolean(KEY_SOUND, defaultSound)
                .putBoolean(KEY_VIBRATE, defaultVibrate)
                .apply();
        return scheduleFromArray(context, itemsJson, defaultSound, defaultVibrate);
    }

    public static void rescheduleFromPrefs(Context context) {
        if (context == null) return;
        SharedPreferences sp = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String json = sp.getString(KEY_ITEMS, "[]");
        boolean s = sp.getBoolean(KEY_SOUND, false);
        boolean v = sp.getBoolean(KEY_VIBRATE, true);
        scheduleFromArray(context, json, s, v);
    }

    private static int scheduleFromArray(Context context, String itemsJson, boolean defaultSound, boolean defaultVibrate) {
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return 0;
        int piFlags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M ? PendingIntent.FLAG_IMMUTABLE : 0);

        for (int i = 0; i < MAX_SLOTS; i++) {
            Intent cancelIntent = new Intent(context, PantheonReminderReceiver.class);
            cancelIntent.setAction(ACTION_FIRE);
            PendingIntent oldPi = PendingIntent.getBroadcast(context, BASE_REQ_CODE + i, cancelIntent, piFlags);
            am.cancel(oldPi);
        }

        int scheduled = 0;
        long now = System.currentTimeMillis();
        try {
            JSONArray arr = new JSONArray(itemsJson != null ? itemsJson : "[]");
            int limit = Math.min(arr.length(), MAX_SLOTS);
            for (int i = 0; i < limit; i++) {
                JSONObject it = arr.optJSONObject(i);
                if (it == null) continue;
                long atMs = it.optLong("atMs", 0L);
                if (atMs <= now + 2000L) continue;

                Intent fireIntent = new Intent(context, PantheonReminderReceiver.class);
                fireIntent.setAction(ACTION_FIRE);
                fireIntent.putExtra("id", BASE_REQ_CODE + i);
                fireIntent.putExtra("title", it.optString("title", "Pantheon"));
                fireIntent.putExtra("body", it.optString("body", ""));
                fireIntent.putExtra("kind", it.optString("kind", "reminder"));
                fireIntent.putExtra("dedupeKey", it.optString("dedupeKey", ""));
                fireIntent.putExtra("sound", it.optBoolean("sound", defaultSound));
                fireIntent.putExtra("vibrate", it.optBoolean("vibrate", defaultVibrate));

                PendingIntent pi = PendingIntent.getBroadcast(context, BASE_REQ_CODE + i, fireIntent, piFlags);
                boolean canExact = true;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    canExact = am.canScheduleExactAlarms();
                }
                try {
                    if (canExact && Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                        am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, atMs, pi);
                    } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                        am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, atMs, pi);
                    } else {
                        am.setExact(AlarmManager.RTC_WAKEUP, atMs, pi);
                    }
                    scheduled++;
                } catch (SecurityException se) {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                        am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, atMs, pi);
                    } else {
                        am.set(AlarmManager.RTC_WAKEUP, atMs, pi);
                    }
                    scheduled++;
                }
            }
        } catch (Exception ignored) {
        }
        return scheduled;
    }
}
