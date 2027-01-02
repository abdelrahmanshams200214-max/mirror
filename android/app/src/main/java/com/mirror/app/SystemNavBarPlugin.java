package com.mirror.app;

import android.app.Activity;
import android.graphics.Color;
import android.os.Build;
import android.view.View;
import android.view.Window;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "SystemNavBar")
public class SystemNavBarPlugin extends Plugin {

    @PluginMethod
    public void setStyle(PluginCall call) {
        boolean isLight = Boolean.TRUE.equals(call.getBoolean("isLight", false));
        String colorHex = call.getString("color");

        Activity activity = getActivity();
        if (activity == null) {
            call.resolve();
            return;
        }

        activity.runOnUiThread(() -> {
            if (activity.isFinishing() || activity.isDestroyed()) {
                call.resolve();
                return;
            }
            Window window = activity.getWindow();
            if (window != null) {
                View decorView = window.getDecorView();
                WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(
                    window,
                    decorView
                );
                controller.setAppearanceLightNavigationBars(isLight);

                if (
                    Build.VERSION.SDK_INT < 35 &&
                    colorHex != null &&
                    !colorHex.trim().isEmpty()
                ) {
                    try {
                        int parsedColor = Color.parseColor(colorHex.trim());
                        setLegacyNavBarColor(window, parsedColor);
                    } catch (IllegalArgumentException ignored) {
                        // Ignore malformed color values safely
                    }
                }
            }
            call.resolve();
        });
    }

    @SuppressWarnings("deprecation")
    private static void setLegacyNavBarColor(Window window, int color) {
        window.setNavigationBarColor(color);
    }
}
