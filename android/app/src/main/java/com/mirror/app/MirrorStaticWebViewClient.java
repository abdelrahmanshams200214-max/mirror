package com.mirror.app;

import android.net.Uri;
import android.os.Build;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeWebViewClient;
import java.io.IOException;
import java.io.InputStream;
import java.util.Map;

/**
 * Rewrites extensionless local route requests (e.g. {@code /ar/}, {@code /ar/today/},
 * {@code /en/goals/detail/}) to their exported static {@code index.html} files before delegating
 * to Capacitor's {@link BridgeWebViewClient}. This prevents {@code WebViewLocalServer}'s
 * {@code html5mode} fallback from serving the root {@code index.html} meta-refresh in a loop.
 */
public class MirrorStaticWebViewClient extends BridgeWebViewClient {

    private static final String CAPACITOR_FILE_PREFIX = "/_capacitor_file_";
    private static final String CAPACITOR_CONTENT_PREFIX = "/_capacitor_content_";
    private static final String CAPACITOR_HTTP_INTERCEPTOR_PREFIX = "/_capacitor_http_interceptor_";
    private static final String CORDOVA_JS_PATH = "/cordova.js";
    private static final String FAVICON_PATH = "/favicon.ico";

    private final Bridge mirrorBridge;

    public MirrorStaticWebViewClient(Bridge bridge) {
        super(bridge);
        this.mirrorBridge = bridge;
    }

    /**
     * Pure deterministic helper that maps an extensionless local GET path to its trailing
     * {@code /index.html} asset path, or returns {@code null} when the request must pass through
     * untouched to Capacitor's default handler.
     */
    static String computeRewritePath(
        String method,
        String requestHost,
        String bridgeHost,
        String path
    ) {
        if (method == null || !"GET".equalsIgnoreCase(method)) {
            return null;
        }
        if (
            requestHost == null ||
            bridgeHost == null ||
            !requestHost.equalsIgnoreCase(bridgeHost)
        ) {
            return null;
        }
        if (path == null || path.isEmpty() || "/".equals(path) || path.contains("..")) {
            return null;
        }
        if (
            path.startsWith(CAPACITOR_FILE_PREFIX) ||
            path.startsWith(CAPACITOR_CONTENT_PREFIX) ||
            path.startsWith(CAPACITOR_HTTP_INTERCEPTOR_PREFIX) ||
            CORDOVA_JS_PATH.equals(path) ||
            FAVICON_PATH.equalsIgnoreCase(path)
        ) {
            return null;
        }

        int end = path.length();
        while (end > 0 && path.charAt(end - 1) == '/') {
            end--;
        }
        if (end == 0) {
            return null;
        }

        String trimmed = path.substring(0, end);
        int lastSlash = trimmed.lastIndexOf('/');
        String lastSegment = lastSlash >= 0 ? trimmed.substring(lastSlash + 1) : trimmed;
        if (lastSegment.isEmpty() || lastSegment.contains(".")) {
            return null;
        }

        return trimmed + "/index.html";
    }

    @Override
    public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
        if (request == null || request.getUrl() == null || mirrorBridge == null) {
            return null;
        }

        Uri uri = request.getUrl();
        String rewrittenPath = computeRewritePath(
            request.getMethod(),
            uri.getHost(),
            mirrorBridge.getHost(),
            uri.getPath()
        );

        if (rewrittenPath != null) {
            Uri rewrittenUri = uri.buildUpon().path(rewrittenPath).build();
            WebResourceRequest wrapped = new RewrittenWebResourceRequest(request, rewrittenUri);
            WebResourceResponse res = super.shouldInterceptRequest(view, wrapped);
            if (isUsableResponse(res)) {
                return res;
            }
            closeQuietly(res);
        }

        return super.shouldInterceptRequest(view, request);
    }

    private static boolean isUsableResponse(WebResourceResponse res) {
        if (res == null) {
            return false;
        }
        int statusCode = res.getStatusCode();
        if (statusCode < 200 || statusCode >= 400) {
            return false;
        }
        InputStream data = res.getData();
        if (data == null) {
            return false;
        }
        try {
            // Guards against Capacitor JSInjector returning an empty 200 ByteArrayInputStream on missing assets.
            return data.available() > 0;
        } catch (IOException ignored) {
            return false;
        }
    }

    private static void closeQuietly(WebResourceResponse res) {
        if (res == null) {
            return;
        }
        InputStream data = res.getData();
        if (data == null) {
            return;
        }
        try {
            data.close();
        } catch (IOException ignored) {
            // Ignore close failures while falling back to the original request.
        }
    }

    private static final class RewrittenWebResourceRequest implements WebResourceRequest {

        private final WebResourceRequest delegate;
        private final Uri rewrittenUri;

        RewrittenWebResourceRequest(WebResourceRequest delegate, Uri rewrittenUri) {
            this.delegate = delegate;
            this.rewrittenUri = rewrittenUri;
        }

        @Override
        public Uri getUrl() {
            return rewrittenUri;
        }

        @Override
        public boolean isForMainFrame() {
            return delegate.isForMainFrame();
        }

        @Override
        public boolean isRedirect() {
            return Build.VERSION.SDK_INT >= Build.VERSION_CODES.N && delegate.isRedirect();
        }

        @Override
        public boolean hasGesture() {
            return delegate.hasGesture();
        }

        @Override
        public String getMethod() {
            return delegate.getMethod();
        }

        @Override
        public Map<String, String> getRequestHeaders() {
            return delegate.getRequestHeaders();
        }
    }
}
