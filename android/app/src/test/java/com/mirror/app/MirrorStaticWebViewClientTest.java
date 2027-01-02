package com.mirror.app;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;

import org.junit.Test;

public class MirrorStaticWebViewClientTest {

    private static final String HOST = "localhost";

    @Test
    public void rewritesLocalizedRoutesWithAndWithoutTrailingSlash() {
        assertEquals(
            "/ar/index.html",
            MirrorStaticWebViewClient.computeRewritePath("GET", HOST, HOST, "/ar")
        );
        assertEquals(
            "/ar/index.html",
            MirrorStaticWebViewClient.computeRewritePath("GET", HOST, HOST, "/ar/")
        );
        assertEquals(
            "/en/index.html",
            MirrorStaticWebViewClient.computeRewritePath("get", "LOCALHOST", HOST, "/en")
        );
        assertEquals(
            "/en/index.html",
            MirrorStaticWebViewClient.computeRewritePath("GET", HOST, HOST, "/en/")
        );
        assertEquals(
            "/ar/today/index.html",
            MirrorStaticWebViewClient.computeRewritePath("GET", HOST, HOST, "/ar/today")
        );
        assertEquals(
            "/ar/today/index.html",
            MirrorStaticWebViewClient.computeRewritePath("GET", HOST, HOST, "/ar/today/")
        );
        assertEquals(
            "/ar/today/index.html",
            MirrorStaticWebViewClient.computeRewritePath("GET", HOST, HOST, "/ar/today///")
        );
    }

    @Test
    public void rewritesNestedDetailAndAuthCallbackRoutes() {
        assertEquals(
            "/en/goals/detail/index.html",
            MirrorStaticWebViewClient.computeRewritePath(
                "GET",
                HOST,
                HOST,
                "/en/goals/detail/"
            )
        );
        assertEquals(
            "/ar/auth/callback/index.html",
            MirrorStaticWebViewClient.computeRewritePath(
                "GET",
                HOST,
                HOST,
                "/ar/auth/callback/"
            )
        );
    }

    @Test
    public void skipsRootEmptyAndStaticAssetPaths() {
        assertNull(MirrorStaticWebViewClient.computeRewritePath("GET", HOST, HOST, null));
        assertNull(MirrorStaticWebViewClient.computeRewritePath("GET", HOST, HOST, ""));
        assertNull(MirrorStaticWebViewClient.computeRewritePath("GET", HOST, HOST, "/"));
        assertNull(MirrorStaticWebViewClient.computeRewritePath("GET", HOST, HOST, "///"));
        assertNull(
            MirrorStaticWebViewClient.computeRewritePath(
                "GET",
                HOST,
                HOST,
                "/_next/static/chunks/app.js"
            )
        );
        assertNull(
            MirrorStaticWebViewClient.computeRewritePath(
                "GET",
                HOST,
                HOST,
                "/_next/static/media/ibm-plex.woff2"
            )
        );
        assertNull(
            MirrorStaticWebViewClient.computeRewritePath(
                "GET",
                HOST,
                HOST,
                "/_next/static/css/main.css"
            )
        );
        assertNull(
            MirrorStaticWebViewClient.computeRewritePath("GET", HOST, HOST, "/ar/index.html")
        );
        assertNull(
            MirrorStaticWebViewClient.computeRewritePath("GET", HOST, HOST, "/icon.svg")
        );
        assertNull(
            MirrorStaticWebViewClient.computeRewritePath("GET", HOST, HOST, "/robots.txt")
        );
    }

    @Test
    public void skipsCapacitorInternalPathsAndTraversal() {
        assertNull(
            MirrorStaticWebViewClient.computeRewritePath(
                "GET",
                HOST,
                HOST,
                "/_capacitor_file_/data/user/0/com.mirror.app/cache/item"
            )
        );
        assertNull(
            MirrorStaticWebViewClient.computeRewritePath(
                "GET",
                HOST,
                HOST,
                "/_capacitor_content_/media/external/images/42"
            )
        );
        assertNull(
            MirrorStaticWebViewClient.computeRewritePath(
                "GET",
                HOST,
                HOST,
                "/_capacitor_http_interceptor_"
            )
        );
        assertNull(
            MirrorStaticWebViewClient.computeRewritePath("GET", HOST, HOST, "/cordova.js")
        );
        assertNull(
            MirrorStaticWebViewClient.computeRewritePath("GET", HOST, HOST, "/favicon.ico")
        );
        assertNull(
            MirrorStaticWebViewClient.computeRewritePath("GET", HOST, HOST, "/FAVICON.ICO")
        );
        assertNull(
            MirrorStaticWebViewClient.computeRewritePath("GET", HOST, HOST, "/ar/../en")
        );
        assertNull(
            MirrorStaticWebViewClient.computeRewritePath("GET", HOST, HOST, "/..")
        );
    }

    @Test
    public void skipsExternalHostsAndNonGetMethods() {
        assertNull(
            MirrorStaticWebViewClient.computeRewritePath(
                "GET",
                "your-project-ref.supabase.co",
                HOST,
                "/rest/v1/profiles"
            )
        );
        assertNull(MirrorStaticWebViewClient.computeRewritePath("GET", null, HOST, "/ar/"));
        assertNull(MirrorStaticWebViewClient.computeRewritePath("GET", HOST, null, "/ar/"));
        assertNull(MirrorStaticWebViewClient.computeRewritePath("POST", HOST, HOST, "/ar/"));
        assertNull(
            MirrorStaticWebViewClient.computeRewritePath("OPTIONS", HOST, HOST, "/ar/")
        );
        assertNull(MirrorStaticWebViewClient.computeRewritePath(null, HOST, HOST, "/ar/"));
    }
}
