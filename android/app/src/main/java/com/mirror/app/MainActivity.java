package com.mirror.app;

import android.os.Bundle;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.webkit.WebView;
import androidx.core.content.ContextCompat;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import java.util.Locale;

public class MainActivity extends BridgeActivity {

    private int lastTopInsetPx = 0;
    private int lastBottomInsetPx = 0;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(SystemNavBarPlugin.class);
        super.onCreate(savedInstanceState);

        if (bridge != null) {
            bridge.setWebViewClient(new MirrorStaticWebViewClient(bridge));
            WebView webView = bridge.getWebView();
            if (webView != null) {
                // Posting ensures the initial /ar/ load runs through MirrorStaticWebViewClient
                // after Bridge.load() setup without racing Capgo OTA serverBasePath or
                // interfering with mirror://auth/callback deep links via bridge.getIntentUri().
                webView.post(() -> webView.loadUrl(bridge.getAppUrl() + "/ar/"));
            }
        }

        Window window = getWindow();
        WindowCompat.setDecorFitsSystemWindows(window, false);
        int bgColor = ContextCompat.getColor(this, R.color.mirror_splash_bg);
        window.getDecorView().setBackgroundColor(bgColor);

        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(
            window,
            window.getDecorView()
        );
        controller.setAppearanceLightStatusBars(false);
        controller.setAppearanceLightNavigationBars(false);

        attachSafeAreaInsetObserver(window.getDecorView());
    }

    @Override
    public void onResume() {
        super.onResume();
        ViewCompat.requestApplyInsets(getWindow().getDecorView());
        injectSafeAreaCssVars(lastTopInsetPx, lastBottomInsetPx);
    }

    /**
     * Observes Android 15 Edge-to-Edge systemBars + displayCutout insets without consuming them,
     * allowing `@capawesome/capacitor-android-edge-to-edge-support` to manage WebView margins while
     * injecting `--safe-top` and `--safe-bottom` CSS px fallbacks without double-padding.
     */
    private void attachSafeAreaInsetObserver(View decorView) {
        ViewCompat.setOnApplyWindowInsetsListener(decorView, (view, windowInsets) -> {
            Insets insets = windowInsets.getInsets(
                WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
            );
            lastTopInsetPx = insets.top;
            lastBottomInsetPx = insets.bottom;
            injectSafeAreaCssVars(insets.top, insets.bottom);
            return windowInsets;
        });
        ViewCompat.requestApplyInsets(decorView);
    }

    private void injectSafeAreaCssVars(int rawTopPx, int rawBottomPx) {
        if (bridge == null) return;
        WebView webView = bridge.getWebView();
        if (webView == null) return;

        webView.post(() -> {
            float density = getResources().getDisplayMetrics().density;
            if (density <= 0f) density = 1f;

            int topMargin = 0;
            int bottomMargin = 0;
            ViewGroup.LayoutParams lp = webView.getLayoutParams();
            if (lp instanceof ViewGroup.MarginLayoutParams) {
                ViewGroup.MarginLayoutParams mlp = (ViewGroup.MarginLayoutParams) lp;
                topMargin = mlp.topMargin;
                bottomMargin = mlp.bottomMargin;
            }

            float safeTopCssPx = topMargin > 0 ? 0f : (rawTopPx / density);
            float safeBottomCssPx = bottomMargin > 0 ? 0f : (rawBottomPx / density);

            String js = String.format(
                Locale.US,
                "document.documentElement.style.setProperty('--safe-top','%.2fpx');" +
                "document.documentElement.style.setProperty('--safe-bottom','%.2fpx');",
                safeTopCssPx,
                safeBottomCssPx
            );
            webView.evaluateJavascript(js, null);
        });
    }
}
