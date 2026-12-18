import fs from "fs";
import path from "path";

const root = process.cwd();
const tplDir = path.join(root, "native-templates", "android-widgets");
const androidMain = path.join(root, "android", "app", "src", "main");

if (!fs.existsSync(androidMain)) {
  console.log("[inject-android-widgets] android/ bulunamadı, atlanıyor.");
  process.exit(0);
}

function copyDirRecursive(src, dst) {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dst, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dst, entry.name);
    if (entry.isDirectory()) copyDirRecursive(s, d);
    else fs.copyFileSync(s, d);
  }
}

// 1. Java sınıflarını kopyala
const javaDst = path.join(androidMain, "java", "com", "pantheon", "workspace", "widgets");
copyDirRecursive(path.join(tplDir, "java"), javaDst);

// 2. XML kaynaklarını kopyala
copyDirRecursive(path.join(tplDir, "res"), path.join(androidMain, "res"));

// 2b. Android 13+ temalı ikon (<monochrome>) enjeksiyonu
for (const launcherName of ["ic_launcher.xml", "ic_launcher_round.xml"]) {
  const lp = path.join(androidMain, "res", "mipmap-anydpi-v26", launcherName);
  if (fs.existsSync(lp)) {
    let xml = fs.readFileSync(lp, "utf8");
    if (xml.includes("</adaptive-icon>") && !xml.includes("<monochrome")) {
      xml = xml.replace(
        "</adaptive-icon>",
        '    <monochrome android:drawable="@drawable/ic_launcher_monochrome" />\n</adaptive-icon>'
      );
      fs.writeFileSync(lp, xml, "utf8");
    }
  }
}

// 3. AndroidManifest.xml içine bildirim izinleri, hatırlatıcı receiver ve 7 widget receiver ekle
const manifestPath = path.join(androidMain, "AndroidManifest.xml");
if (fs.existsSync(manifestPath)) {
  let manifest = fs.readFileSync(manifestPath, "utf8");
  const reqPerms = [
    "android.permission.POST_NOTIFICATIONS",
    "android.permission.VIBRATE",
    "android.permission.SCHEDULE_EXACT_ALARM",
    "android.permission.RECEIVE_BOOT_COMPLETED",
    "android.permission.WAKE_LOCK",
  ];
  const permSnippets = reqPerms
    .filter((p) => !manifest.includes(p))
    .map((p) => `    <uses-permission android:name="${p}" />`)
    .join("\n");
  if (permSnippets) {
    manifest = manifest.replace("<application", `${permSnippets}\n\n    <application`);
  }
  if (!manifest.includes("PantheonReminderReceiver")) {
    const reminderReceiver = `
        <receiver android:name="com.pantheon.workspace.widgets.PantheonReminderReceiver" android:exported="false">
            <intent-filter>
                <action android:name="com.pantheon.workspace.ACTION_FIRE_REMINDER" />
                <action android:name="android.intent.action.BOOT_COMPLETED" />
                <action android:name="android.intent.action.MY_PACKAGE_REPLACED" />
            </intent-filter>
        </receiver>
    </application>`;
    manifest = manifest.replace("</application>", reminderReceiver);
  }
  if (!manifest.includes("CountdownWidgetProvider")) {
    const receivers = `
        <receiver android:name="com.pantheon.workspace.widgets.CountdownWidgetProvider" android:label="Pantheon · Geri Sayım" android:exported="true">
            <intent-filter><action android:name="android.appwidget.action.APPWIDGET_UPDATE" /></intent-filter>
            <meta-data android:name="android.appwidget.provider" android:resource="@xml/widget_countdown_info" />
        </receiver>
        <receiver android:name="com.pantheon.workspace.widgets.StickyWidgetProvider" android:label="Pantheon · Yapışkan Not" android:exported="true">
            <intent-filter><action android:name="android.appwidget.action.APPWIDGET_UPDATE" /></intent-filter>
            <meta-data android:name="android.appwidget.provider" android:resource="@xml/widget_sticky_info" />
        </receiver>
        <receiver android:name="com.pantheon.workspace.widgets.HabitsWidgetProvider" android:label="Pantheon · Alışkanlıklar" android:exported="true">
            <intent-filter><action android:name="android.appwidget.action.APPWIDGET_UPDATE" /></intent-filter>
            <meta-data android:name="android.appwidget.provider" android:resource="@xml/widget_habits_info" />
        </receiver>
        <receiver android:name="com.pantheon.workspace.widgets.TimeBlockWidgetProvider" android:label="Pantheon · 24 Saat" android:exported="true">
            <intent-filter><action android:name="android.appwidget.action.APPWIDGET_UPDATE" /></intent-filter>
            <meta-data android:name="android.appwidget.provider" android:resource="@xml/widget_timeblock_info" />
        </receiver>
        <receiver android:name="com.pantheon.workspace.widgets.CalendarWidgetProvider" android:label="Pantheon · Takvim" android:exported="true">
            <intent-filter><action android:name="android.appwidget.action.APPWIDGET_UPDATE" /></intent-filter>
            <meta-data android:name="android.appwidget.provider" android:resource="@xml/widget_calendar_info" />
        </receiver>
        <receiver android:name="com.pantheon.workspace.widgets.CalendarLargeWidgetProvider" android:label="Pantheon · Takvim (Büyük)" android:exported="true">
            <intent-filter><action android:name="android.appwidget.action.APPWIDGET_UPDATE" /></intent-filter>
            <meta-data android:name="android.appwidget.provider" android:resource="@xml/widget_calendar_lg_info" />
        </receiver>
        <receiver android:name="com.pantheon.workspace.widgets.QuickCaptureWidgetProvider" android:label="Pantheon · Hızlı Yakalama" android:exported="true">
            <intent-filter><action android:name="android.appwidget.action.APPWIDGET_UPDATE" /></intent-filter>
            <meta-data android:name="android.appwidget.provider" android:resource="@xml/widget_quickcapture_info" />
        </receiver>
    </application>`;
    manifest = manifest.replace("</application>", receivers);
  }
  fs.writeFileSync(manifestPath, manifest, "utf8");
}

// 4. MainActivity.java içine PantheonWidgetBridgePlugin kaydet
const mainActPath = path.join(androidMain, "java", "com", "pantheon", "workspace", "MainActivity.java");
if (fs.existsSync(mainActPath)) {
  let mainJava = fs.readFileSync(mainActPath, "utf8");
  if (!mainJava.includes("PantheonWidgetBridgePlugin")) {
    const patched = `package com.pantheon.workspace;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;
import com.pantheon.workspace.widgets.PantheonWidgetBridgePlugin;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(PantheonWidgetBridgePlugin.class);
        super.onCreate(savedInstanceState);
    }
}
`;
    fs.writeFileSync(mainActPath, patched, "utf8");
  }
}

// 5. Android açılış ekranından uygulama simgesini kaldır (düz #08090d geçiş)
const resDir = path.join(androidMain, "res");
const valuesDir = path.join(resDir, "values");
const stylesPath = path.join(valuesDir, "styles.xml");
if (fs.existsSync(stylesPath)) {
  let stylesXml = fs.readFileSync(stylesPath, "utf8");
  stylesXml = stylesXml.replace(
    /<item name="android:background">@drawable\/splash<\/item>/g,
    '<item name="android:background">#08090d</item>'
  );
  fs.writeFileSync(stylesPath, stylesXml, "utf8");
}
const v31Dir = path.join(resDir, "values-v31");
fs.mkdirSync(v31Dir, { recursive: true });
const v31Styles = `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <style name="AppTheme.NoActionBarLaunch" parent="Theme.SplashScreen">
        <item name="android:windowSplashScreenBackground">#08090d</item>
        <item name="android:windowSplashScreenAnimatedIcon">@android:color/transparent</item>
        <item name="android:windowSplashScreenIconBackgroundColor">#08090d</item>
        <item name="windowSplashScreenBackground">#08090d</item>
        <item name="windowSplashScreenAnimatedIcon">@android:color/transparent</item>
        <item name="postSplashScreenTheme">@style/AppTheme.NoActionBar</item>
    </style>
</resources>
`;
fs.writeFileSync(path.join(v31Dir, "styles.xml"), v31Styles, "utf8");

console.log("[inject-android-widgets] 7 Android ana ekran widget'ı + köprü + ikonsuz splash başarıyla eklendi.");
