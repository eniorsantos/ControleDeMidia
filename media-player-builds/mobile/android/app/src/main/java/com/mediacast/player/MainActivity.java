package com.mediacast.player;

import android.os.Bundle;
import android.view.View;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.PowerManager;
import androidx.annotation.NonNull;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.PluginHandle;
import com.getcapacitor.Plugin;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import org.json.JSONObject;
import org.json.JSONException;

public class MainActivity extends BridgeActivity {

    private PowerManager.WakeLock wakeLock;
    private boolean isKioskMode = false;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // Configura fullscreen imersivo
        setupImmersiveMode();

        // Mantém tela acesa
        acquireWakeLock();

        // Registra plugin customizado para kiosk
        registerPlugin(KioskPlugin.class);
    }

    private void setupImmersiveMode() {
        // Fullscreen imersivo (Android 4.4+)
        View decorView = getWindow().getDecorView();
        int uiOptions = View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                | View.SYSTEM_UI_FLAG_FULLSCREEN
                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_LAYOUT_STABLE;
        decorView.setSystemUiVisibility(uiOptions);

        // Previne redimensionamento com teclado
        getWindow().setSoftInputMode(android.view.WindowManager.LayoutParams.SOFT_INPUT_ADJUST_NOTHING);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus && isKioskMode) {
            setupImmersiveMode();
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (isKioskMode) {
            setupImmersiveMode();
        }
    }

    private void acquireWakeLock() {
        PowerManager powerManager = (PowerManager) getSystemService(POWER_SERVICE);
        if (powerManager != null) {
            wakeLock = powerManager.newWakeLock(PowerManager.FULL_WAKE_LOCK | PowerManager.ACQUIRE_CAUSES_WAKEUP, "MediaCast::WakeLock");
            wakeLock.acquire();
        }
    }

    private void releaseWakeLock() {
        if (wakeLock != null && wakeLock.isHeld()) {
            wakeLock.release();
            wakeLock = null;
        }
    }

    @Override
    protected void onDestroy() {
        releaseWakeLock();
        super.onDestroy();
    }

    // Plugin customizado para controle de kiosk
    @CapacitorPlugin(name = "KioskPlugin")
    public class KioskPlugin extends Plugin {

        @PluginMethod
        public void enableKioskMode(PluginCall call) {
            isKioskMode = true;
            runOnUiThread(() -> {
                setupImmersiveMode();
                // Desabilita botões de navegação e status bar
                View decorView = getWindow().getDecorView();
                decorView.setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                        | View.SYSTEM_UI_FLAG_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION);
            });
            call.resolve();
        }

        @PluginMethod
        public void disableKioskMode(PluginCall call) {
            isKioskMode = false;
            runOnUiThread(() -> {
                View decorView = getWindow().getDecorView();
                decorView.setSystemUiVisibility(View.SYSTEM_UI_FLAG_VISIBLE);
            });
            call.resolve();
        }

        @PluginMethod
        public void setScreenBrightness(PluginCall call) {
            float brightness = call.getFloat("brightness", 1.0f);
            brightness = Math.max(0.01f, Math.min(1.0f, brightness));
            runOnUiThread(() -> {
                android.view.WindowManager.LayoutParams layout = getWindow().getAttributes();
                layout.screenBrightness = brightness;
                getWindow().setAttributes(layout);
            });
            call.resolve();
        }

        @PluginMethod
        public void keepScreenOn(PluginCall call) {
            boolean keepOn = call.getBoolean("keepOn", true);
            runOnUiThread(() -> {
                if (keepOn) {
                    getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                } else {
                    getWindow().clearFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                }
            });
            call.resolve();
        }

        @PluginMethod
        public void launchOnBoot(PluginCall call) {
            boolean enable = call.getBoolean("enable", true);
            // Configura receiver para BOOT_COMPLETED
            // Requer implementação de BroadcastReceiver separada
            call.resolve();
        }

        @PluginMethod
        public void isDeviceOwner(PluginCall call) {
            // Verifica se é device owner (para kiosk mode real)
            boolean isOwner = false;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                android.app.admin.DevicePolicyManager dpm = (android.app.admin.DevicePolicyManager) getSystemService(DEVICE_POLICY_SERVICE);
                android.content.ComponentName admin = new android.content.ComponentName(this, AdminReceiver.class);
                isOwner = dpm.isDeviceOwnerApp(getPackageName());
            }
            call.resolve(new JSONObject().put("isDeviceOwner", isOwner));
        }
    }

    // BroadcastReceiver para auto-start no boot
    public static class BootReceiver extends android.content.BroadcastReceiver {
        @Override
        public void onReceive(android.content.Context context, android.content.Intent intent) {
            if (Intent.ACTION_BOOT_COMPLETED.equals(intent.getAction()) ||
                Intent.ACTION_LOCKED_BOOT_COMPLETED.equals(intent.getAction())) {
                Intent launchIntent = context.getPackageManager().getLaunchIntentForPackage(context.getPackageName());
                if (launchIntent != null) {
                    launchIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    launchIntent.putExtra("autostart", true);
                    launchIntent.putExtra("kiosk", true);
                    context.startActivity(launchIntent);
                }
            }
        }
    }

    // DeviceAdminReceiver para kiosk mode real (Android 5+)
    public static class AdminReceiver extends android.app.admin.DeviceAdminReceiver {
        @Override
        public void onEnabled(android.content.Context context, android.content.Intent intent) {
            super.onEnabled(context, intent);
        }

        @Override
        public void onDisabled(android.content.Context context, android.content.Intent intent) {
            super.onDisabled(context, intent);
        }
    }
}