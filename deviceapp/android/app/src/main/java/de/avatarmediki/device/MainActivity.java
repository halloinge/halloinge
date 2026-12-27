package de.avatarmediki.device;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.os.BatteryManager;
import android.os.Build;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.net.wifi.WifiInfo;
import android.net.wifi.WifiManager;
import android.os.Bundle;
import android.os.Message;
import android.provider.Settings;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

import org.json.JSONException;
import org.json.JSONObject;

public final class MainActivity extends Activity {
    private static final int MEDIA_PERMISSION_REQUEST = 4101;
    private static final int FILE_CHOOSER_REQUEST = 4102;
    private static final int NETWORK_PERMISSION_REQUEST = 4103;

    private WebView webView;
    private View offlineView;
    private View customView;
    private WebChromeClient.CustomViewCallback customViewCallback;
    private PermissionRequest pendingMediaRequest;
    private ValueCallback<Uri[]> pendingFileChooser;
    private boolean authFlowActive;
    private boolean bridgeAttached;
    private boolean currentLoadFailed;
    private boolean networkPermissionRequested;
    private volatile int appliedBrightnessPercent = -1;
    private String lastTrustedUrl = BuildConfig.APP_URL;
    private String trustedOrigin;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        trustedOrigin = originOf(Uri.parse(BuildConfig.APP_URL));
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        showSystemUi();

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.BLACK);

        webView = new WebView(this);
        webView.setBackgroundColor(Color.BLACK);
        root.addView(webView, new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT
        ));

        offlineView = createOfflineView();
        root.addView(offlineView, new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT
        ));

        setContentView(root);
        configureWebView();

        if (savedInstanceState == null || webView.restoreState(savedInstanceState) == null) {
            webView.loadUrl(BuildConfig.APP_URL);
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void configureWebView() {
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setSafeBrowsingEnabled(true);
        settings.setSupportMultipleWindows(true);
        settings.setJavaScriptCanOpenWindowsAutomatically(true);
        settings.setUserAgentString(
            settings.getUserAgentString() + " AvatarMediKiAndroid/" + BuildConfig.VERSION_NAME
        );

        CookieManager cookieManager = CookieManager.getInstance();
        cookieManager.setAcceptCookie(true);
        cookieManager.setAcceptThirdPartyCookies(webView, true);

        attachNativeBridge();
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);
        webView.setWebViewClient(new DeviceWebViewClient());
        webView.setWebChromeClient(new DeviceWebChromeClient());
        webView.setDownloadListener((url, userAgent, contentDisposition, mimeType, contentLength) ->
            openExternal(Uri.parse(url))
        );
    }

    private View createOfflineView() {
        LinearLayout panel = new LinearLayout(this);
        panel.setOrientation(LinearLayout.VERTICAL);
        panel.setGravity(Gravity.CENTER);
        panel.setPadding(dp(32), dp(32), dp(32), dp(32));
        panel.setBackgroundColor(Color.rgb(0, 0, 0));
        panel.setVisibility(View.GONE);

        TextView title = new TextView(this);
        title.setText(R.string.offline_title);
        title.setTextColor(Color.WHITE);
        title.setTextSize(32);
        title.setGravity(Gravity.CENTER);
        title.setTypeface(title.getTypeface(), android.graphics.Typeface.BOLD);
        panel.addView(title, new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.WRAP_CONTENT
        ));

        TextView message = new TextView(this);
        message.setText(R.string.offline_message);
        message.setTextColor(Color.rgb(215, 229, 226));
        message.setTextSize(19);
        message.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams messageLayout = new LinearLayout.LayoutParams(
            Math.min(dp(680), getResources().getDisplayMetrics().widthPixels - dp(64)),
            ViewGroup.LayoutParams.WRAP_CONTENT
        );
        messageLayout.topMargin = dp(18);
        panel.addView(message, messageLayout);

        Button retry = new Button(this);
        retry.setText(R.string.retry);
        retry.setAllCaps(false);
        retry.setTextSize(19);
        retry.setTextColor(Color.rgb(18, 22, 25));
        retry.setTypeface(retry.getTypeface(), android.graphics.Typeface.BOLD);
        retry.setMinHeight(dp(60));
        retry.setPadding(dp(28), dp(12), dp(28), dp(12));
        retry.setBackgroundTintList(ColorStateList.valueOf(Color.WHITE));
        retry.setOnClickListener(view -> webView.loadUrl(lastTrustedUrl));
        LinearLayout.LayoutParams retryLayout = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT,
            ViewGroup.LayoutParams.WRAP_CONTENT
        );
        retryLayout.topMargin = dp(28);
        panel.addView(retry, retryLayout);
        return panel;
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    private void attachNativeBridge() {
        if (bridgeAttached) return;
        webView.addJavascriptInterface(new AndroidDeviceBridge(), "AvatarMediKiAndroid");
        bridgeAttached = true;
    }

    private void detachNativeBridge() {
        if (!bridgeAttached) return;
        webView.removeJavascriptInterface("AvatarMediKiAndroid");
        bridgeAttached = false;
    }

    private boolean handleMainFrameNavigation(Uri uri) {
        if (isTrustedAppUri(uri)) {
            authFlowActive = false;
            attachNativeBridge();
            return false;
        }
        if (isAllowedAuthenticationNavigation(uri)) {
            authFlowActive = true;
            detachNativeBridge();
            return false;
        }
        openExternal(uri);
        return true;
    }

    private boolean isAllowedAuthenticationNavigation(Uri target) {
        if (!"https".equalsIgnoreCase(target.getScheme())) return false;
        if (authFlowActive) return true;

        Uri current = Uri.parse(webView.getUrl() == null ? "" : webView.getUrl());
        if (isTrustedAppUri(current)) {
            String path = current.getPath() == null ? "" : current.getPath();
            if (path.equals("/auth/login") || path.equals("/auth/logout")) return true;
        }

        String redirectUri = target.getQueryParameter("redirect_uri");
        return redirectUri != null && isTrustedAppUri(Uri.parse(redirectUri));
    }

    private boolean isTrustedAppUri(Uri uri) {
        return trustedOrigin.equals(originOf(uri));
    }

    private static String originOf(Uri uri) {
        String scheme = uri.getScheme();
        String host = uri.getHost();
        if (scheme == null || host == null) return "";
        int port = uri.getPort();
        boolean defaultPort = port == -1
            || ("https".equalsIgnoreCase(scheme) && port == 443)
            || ("http".equalsIgnoreCase(scheme) && port == 80);
        return scheme.toLowerCase(Locale.ROOT) + "://" + host.toLowerCase(Locale.ROOT)
            + (defaultPort ? "" : ":" + port);
    }

    private void openExternal(Uri uri) {
        String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
        if (!scheme.equals("https") && !scheme.equals("http")
            && !scheme.equals("mailto") && !scheme.equals("tel")) {
            return;
        }
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, uri));
        } catch (ActivityNotFoundException ignored) {
            // The device has no app registered for this safe URL type.
        }
    }

    private void requestNetworkDetailsPermissionIfNeeded() {
        String requiredPermission = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
            ? Manifest.permission.NEARBY_WIFI_DEVICES
            : Manifest.permission.ACCESS_FINE_LOCATION;
        if (checkSelfPermission(requiredPermission) == PackageManager.PERMISSION_GRANTED
            || networkPermissionRequested) {
            return;
        }
        networkPermissionRequested = true;
        String[] permissions = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
            ? new String[] { Manifest.permission.NEARBY_WIFI_DEVICES }
            : new String[] {
                Manifest.permission.ACCESS_COARSE_LOCATION,
                Manifest.permission.ACCESS_FINE_LOCATION,
            };
        requestPermissions(permissions, NETWORK_PERMISSION_REQUEST);
    }

    private JSONObject batteryDiagnostics() throws JSONException {
        JSONObject result = new JSONObject();
        Intent status = registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
        if (status == null) {
            result.put("available", false);
            result.put("percent", JSONObject.NULL);
            result.put("charging", JSONObject.NULL);
            return result;
        }

        int level = status.getIntExtra(BatteryManager.EXTRA_LEVEL, -1);
        int scale = status.getIntExtra(BatteryManager.EXTRA_SCALE, -1);
        int chargingStatus = status.getIntExtra(BatteryManager.EXTRA_STATUS, -1);
        boolean available = level >= 0 && scale > 0;
        result.put("available", available);
        result.put("percent", available
            ? Math.max(0, Math.min(100, Math.round(level * 100f / scale)))
            : JSONObject.NULL);
        result.put("charging", chargingStatus == BatteryManager.BATTERY_STATUS_CHARGING
            || chargingStatus == BatteryManager.BATTERY_STATUS_FULL);
        return result;
    }

    @SuppressWarnings("deprecation")
    private WifiInfo activeWifiInfo(NetworkCapabilities capabilities) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
            && capabilities.getTransportInfo() instanceof WifiInfo) {
            return (WifiInfo) capabilities.getTransportInfo();
        }
        WifiManager wifiManager = (WifiManager) getApplicationContext()
            .getSystemService(Context.WIFI_SERVICE);
        return wifiManager == null ? null : wifiManager.getConnectionInfo();
    }

    private String readableSsid(WifiInfo wifiInfo) {
        if (wifiInfo == null) return null;
        String ssid = wifiInfo.getSSID();
        if (ssid == null || ssid.isBlank() || WifiManager.UNKNOWN_SSID.equals(ssid)) return null;
        return ssid.length() >= 2 && ssid.startsWith("\"") && ssid.endsWith("\"")
            ? ssid.substring(1, ssid.length() - 1)
            : ssid;
    }

    private JSONObject networkDiagnostics() throws JSONException {
        JSONObject result = new JSONObject();
        ConnectivityManager manager = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
        Network activeNetwork = manager == null ? null : manager.getActiveNetwork();
        NetworkCapabilities capabilities = activeNetwork == null || manager == null
            ? null
            : manager.getNetworkCapabilities(activeNetwork);
        boolean online = capabilities != null
            && capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
        String type = "unknown";
        if (!online) type = "offline";
        else if (capabilities.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) type = "wifi";
        else if (capabilities.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)) type = "cellular";
        else if (capabilities.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)) type = "ethernet";
        else if (capabilities.hasTransport(NetworkCapabilities.TRANSPORT_VPN)) type = "vpn";

        String wifiSsid = null;
        Integer wifiSignalPercent = null;
        if ("wifi".equals(type)) {
            WifiInfo wifiInfo = activeWifiInfo(capabilities);
            wifiSsid = readableSsid(wifiInfo);
            if (wifiInfo != null) {
                wifiSignalPercent = Math.max(0, Math.min(
                    100,
                    WifiManager.calculateSignalLevel(wifiInfo.getRssi(), 101)
                ));
            }
        }

        result.put("online", online);
        result.put("type", type);
        result.put("wifiSsid", wifiSsid == null ? JSONObject.NULL : wifiSsid);
        result.put("wifiSignalPercent", wifiSignalPercent == null ? JSONObject.NULL : wifiSignalPercent);
        result.put(
            "estimatedDownlinkMbps",
            capabilities == null || capabilities.getLinkDownstreamBandwidthKbps() <= 0
                ? JSONObject.NULL
                : capabilities.getLinkDownstreamBandwidthKbps() / 1000d
        );
        result.put(
            "estimatedUplinkMbps",
            capabilities == null || capabilities.getLinkUpstreamBandwidthKbps() <= 0
                ? JSONObject.NULL
                : capabilities.getLinkUpstreamBandwidthKbps() / 1000d
        );
        result.put("effectiveType", JSONObject.NULL);
        result.put("rttMs", JSONObject.NULL);
        result.put(
            "simInUse",
            "cellular".equals(type)
                ? true
                : ("wifi".equals(type) || "ethernet".equals(type) || "offline".equals(type))
                    ? false
                    : JSONObject.NULL
        );
        return result;
    }

    private String deviceDiagnosticsResult() {
        try {
            JSONObject result = new JSONObject();
            result.put("battery", batteryDiagnostics());
            result.put("network", networkDiagnostics());
            return result.toString();
        } catch (JSONException ignored) {
            return "{}";
        }
    }

    private void requestWebMediaPermission(PermissionRequest request) {
        if (!isTrustedAppUri(request.getOrigin())) {
            request.deny();
            return;
        }

        List<String> webResources = supportedWebResources(request.getResources(), false);
        if (webResources.isEmpty()) {
            request.deny();
            return;
        }

        List<String> androidPermissions = new ArrayList<>();
        if (webResources.contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE)
            && checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            androidPermissions.add(Manifest.permission.CAMERA);
        }
        if (webResources.contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE)
            && checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            androidPermissions.add(Manifest.permission.RECORD_AUDIO);
        }

        if (androidPermissions.isEmpty()) {
            request.grant(webResources.toArray(new String[0]));
            return;
        }

        if (pendingMediaRequest != null) pendingMediaRequest.deny();
        pendingMediaRequest = request;
        requestPermissions(androidPermissions.toArray(new String[0]), MEDIA_PERMISSION_REQUEST);
    }

    private List<String> supportedWebResources(String[] resources, boolean requireAndroidGrant) {
        List<String> supported = new ArrayList<>();
        for (String resource : resources) {
            if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resource)
                && (!requireAndroidGrant
                    || checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED)) {
                supported.add(resource);
            } else if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resource)
                && (!requireAndroidGrant
                    || checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED)) {
                supported.add(resource);
            }
        }
        return supported;
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode != MEDIA_PERMISSION_REQUEST || pendingMediaRequest == null) return;

        PermissionRequest request = pendingMediaRequest;
        pendingMediaRequest = null;
        List<String> granted = supportedWebResources(request.getResources(), true);
        if (granted.isEmpty() || !isTrustedAppUri(request.getOrigin())) {
            request.deny();
        } else {
            request.grant(granted.toArray(new String[0]));
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != FILE_CHOOSER_REQUEST || pendingFileChooser == null) return;

        ValueCallback<Uri[]> callback = pendingFileChooser;
        pendingFileChooser = null;
        if (resultCode != RESULT_OK || data == null) {
            callback.onReceiveValue(null);
            return;
        }

        List<Uri> selected = new ArrayList<>();
        ClipData clipData = data.getClipData();
        if (clipData != null) {
            for (int index = 0; index < clipData.getItemCount(); index += 1) {
                selected.add(clipData.getItemAt(index).getUri());
            }
        } else if (data.getData() != null) {
            selected.add(data.getData());
        }
        callback.onReceiveValue(selected.isEmpty() ? null : selected.toArray(new Uri[0]));
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        webView.saveState(outState);
        super.onSaveInstanceState(outState);
    }

    private boolean forwardDeviceBack(boolean menuKey) {
        String url = webView.getUrl();
        if (url == null || offlineView.getVisibility() == View.VISIBLE) return false;
        Uri uri = Uri.parse(url);
        if (!isTrustedAppUri(uri)) return false;
        // Keep the Android Back action on the root screen. The hardware
        // Menu key can still open the app menu there.
        if (!menuKey && "/".equals(uri.getPath())) return false;
        webView.evaluateJavascript(
            "window.dispatchEvent(new KeyboardEvent('keydown', " +
            "{key:'Menu',bubbles:true,cancelable:true}))",
            unhandled -> {
                if (!menuKey && "true".equals(unhandled) && !isFinishing() && !isDestroyed()
                        && url.equals(webView.getUrl())) navigateBack();
            }
        );
        return true;
    }

    @Override
    public boolean onKeyDown(int keyCode, KeyEvent event) {
        if (keyCode == KeyEvent.KEYCODE_MENU && customView == null
                && (event.getRepeatCount() > 0 || forwardDeviceBack(true))) return true;
        return super.onKeyDown(keyCode, event);
    }

    @Override
    public void onBackPressed() {
        if (customView != null) {
            hideCustomView();
        } else if (!forwardDeviceBack(false)) {
            navigateBack();
        }
    }

    private void navigateBack() {
        if (webView.canGoBack()) {
            webView.goBack();
        } else {
            moveTaskToBack(true);
        }
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) showSystemUi();
    }

    private void showSystemUi() {
        getWindow().getDecorView().setSystemUiVisibility(
            View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_FULLSCREEN
        );
    }

    private void showCustomView(View view, WebChromeClient.CustomViewCallback callback) {
        if (customView != null) {
            callback.onCustomViewHidden();
            return;
        }
        customView = view;
        customViewCallback = callback;
        ((FrameLayout) webView.getParent()).addView(view, new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT
        ));
        webView.setVisibility(View.INVISIBLE);
        showSystemUi();
    }

    private void hideCustomView() {
        if (customView == null) return;
        ((FrameLayout) customView.getParent()).removeView(customView);
        customView = null;
        webView.setVisibility(View.VISIBLE);
        if (customViewCallback != null) customViewCallback.onCustomViewHidden();
        customViewCallback = null;
        showSystemUi();
    }

    @Override
    protected void onDestroy() {
        if (pendingMediaRequest != null) pendingMediaRequest.deny();
        if (pendingFileChooser != null) pendingFileChooser.onReceiveValue(null);
        if (webView != null) {
            webView.stopLoading();
            webView.removeJavascriptInterface("AvatarMediKiAndroid");
            webView.destroy();
        }
        super.onDestroy();
    }

    private final class DeviceWebViewClient extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            return request.isForMainFrame() && handleMainFrameNavigation(request.getUrl());
        }

        @Override
        @SuppressWarnings("deprecation")
        public boolean shouldOverrideUrlLoading(WebView view, String url) {
            return handleMainFrameNavigation(Uri.parse(url));
        }

        @Override
        public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
            super.onPageStarted(view, url, favicon);
            currentLoadFailed = false;
            if (isTrustedAppUri(Uri.parse(url))) {
                lastTrustedUrl = url;
                attachNativeBridge();
            }
            offlineView.setVisibility(View.GONE);
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            super.onPageFinished(view, url);
            if (!currentLoadFailed) offlineView.setVisibility(View.GONE);
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            super.onReceivedError(view, request, error);
            if (request.isForMainFrame()) {
                currentLoadFailed = true;
                offlineView.setVisibility(View.VISIBLE);
            }
        }

        @Override
        public void onReceivedHttpError(
            WebView view,
            WebResourceRequest request,
            WebResourceResponse errorResponse
        ) {
            super.onReceivedHttpError(view, request, errorResponse);
            if (request.isForMainFrame() && errorResponse.getStatusCode() >= 500) {
                currentLoadFailed = true;
                offlineView.setVisibility(View.VISIBLE);
            }
        }
    }

    private final class DeviceWebChromeClient extends WebChromeClient {
        @Override
        public void onPermissionRequest(PermissionRequest request) {
            runOnUiThread(() -> requestWebMediaPermission(request));
        }

        @Override
        public void onPermissionRequestCanceled(PermissionRequest request) {
            if (pendingMediaRequest == request) pendingMediaRequest = null;
        }

        @Override
        public boolean onShowFileChooser(
            WebView webView,
            ValueCallback<Uri[]> filePathCallback,
            FileChooserParams fileChooserParams
        ) {
            if (pendingFileChooser != null) pendingFileChooser.onReceiveValue(null);
            pendingFileChooser = filePathCallback;
            Intent chooser = fileChooserParams.createIntent();
            chooser.addCategory(Intent.CATEGORY_OPENABLE);
            chooser.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, fileChooserParams.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
            try {
                startActivityForResult(chooser, FILE_CHOOSER_REQUEST);
                return true;
            } catch (ActivityNotFoundException error) {
                pendingFileChooser = null;
                filePathCallback.onReceiveValue(null);
                return false;
            }
        }

        @Override
        public boolean onCreateWindow(WebView view, boolean isDialog, boolean isUserGesture, Message resultMsg) {
            WebView popup = new WebView(MainActivity.this);
            popup.setWebViewClient(new WebViewClient() {
                @Override
                public boolean shouldOverrideUrlLoading(WebView popupView, WebResourceRequest request) {
                    Uri target = request.getUrl();
                    if (isTrustedAppUri(target)) {
                        webView.loadUrl(target.toString());
                    } else {
                        openExternal(target);
                    }
                    popupView.destroy();
                    return true;
                }
            });
            WebView.WebViewTransport transport = (WebView.WebViewTransport) resultMsg.obj;
            transport.setWebView(popup);
            resultMsg.sendToTarget();
            return true;
        }

        @Override
        public void onShowCustomView(View view, CustomViewCallback callback) {
            showCustomView(view, callback);
        }

        @Override
        public void onHideCustomView() {
            hideCustomView();
        }
    }

    private final class AndroidDeviceBridge {
        @JavascriptInterface
        public String getDeviceDiagnostics() {
            runOnUiThread(() -> requestNetworkDetailsPermissionIfNeeded());
            return deviceDiagnosticsResult();
        }

        @JavascriptInterface
        public String getBrightness() {
            return brightnessResult(currentBrightnessPercent());
        }

        @JavascriptInterface
        public String setBrightness(double requestedPercent) {
            int percent = Math.max(0, Math.min(100, (int) Math.round(requestedPercent)));
            appliedBrightnessPercent = percent;
            runOnUiThread(() -> {
                WindowManager.LayoutParams attributes = getWindow().getAttributes();
                attributes.screenBrightness = percent / 100f;
                getWindow().setAttributes(attributes);
            });
            return brightnessResult(percent);
        }

        private int currentBrightnessPercent() {
            if (appliedBrightnessPercent >= 0) return appliedBrightnessPercent;
            try {
                int systemBrightness = Settings.System.getInt(
                    getContentResolver(),
                    Settings.System.SCREEN_BRIGHTNESS
                );
                return Math.max(0, Math.min(100, Math.round(systemBrightness * 100f / 255f)));
            } catch (Settings.SettingNotFoundException ignored) {
                return 50;
            }
        }

        private String brightnessResult(int percent) {
            return "{\"available\":true,\"percent\":" + percent
                + ",\"controller\":\"android-window\"}";
        }
    }
}
