package com.richard.phonetics;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.speech.tts.TextToSpeech;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.util.Locale;
import org.json.JSONObject;

/** Hosts the bundled page and gives it the offline dictionary and the phone's speech engine. */
public class MainActivity extends Activity {
    private WebView web;
    private Dict dict;
    private TextToSpeech tts;
    private volatile boolean ttsReady;
    private boolean loaded;
    private String pending;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        setContentView(web);
        pending = textFrom(getIntent());
        tts = new TextToSpeech(this, new TextToSpeech.OnInitListener() {
            @Override public void onInit(int status) { ttsReady = status == TextToSpeech.SUCCESS; }
        });
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return true; } // only the bundled page
            @Override public void onPageFinished(WebView v, String url) {
                if (!url.startsWith("file:")) return;
                loaded = true;
                deliver();
            }
        });
        web.loadData("<meta name=viewport content='width=device-width'><body style='font:18px sans-serif;padding:40px 24px;"
            + "background:%23f6f7f4;color:%2317221d'>Preparing the offline dictionary. This happens once and takes a few seconds.", "text/html", "utf-8");
        new Thread(new Runnable() {
            @Override public void run() {
                String error = null;
                try { dict = Dict.open(MainActivity.this); } catch (Exception e) { error = String.valueOf(e.getMessage()); }
                final String err = error;
                runOnUiThread(new Runnable() {
                    @Override public void run() {
                        if (isDestroyed()) return;
                        if (err != null) {
                            web.loadData(Uri.encode("Could not unpack the dictionary. The app needs about 100 MB of free space. (" + err + ")"), "text/plain", "utf-8");
                            return;
                        }
                        web.addJavascriptInterface(new Bridge(), "Android");
                        web.loadUrl("file:///android_asset/index.html");
                    }
                });
            }
        }).start();
    }

    private static String textFrom(Intent i) {
        if (i == null) return null;
        CharSequence t = i.getCharSequenceExtra(Intent.EXTRA_PROCESS_TEXT);
        if (t == null) t = i.getCharSequenceExtra(Intent.EXTRA_TEXT);
        return t == null ? null : t.toString();
    }

    private void deliver() {
        if (!loaded || pending == null) return;
        web.evaluateJavascript("openText(" + JSONObject.quote(pending) + ")", null);
        pending = null;
    }

    @Override protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        pending = textFrom(i);
        deliver();
    }

    @Override public void onBackPressed() {
        if (!loaded) { super.onBackPressed(); return; }
        web.evaluateJavascript("goBack()", new ValueCallback<String>() {
            @Override public void onReceiveValue(String v) { if (!"true".equals(v)) finish(); }
        });
    }

    @Override protected void onStop() {
        super.onStop();
        tts.stop();
        if (loaded) web.evaluateJavascript("player.pause()", null);
    }

    @Override protected void onDestroy() {
        tts.shutdown();
        web.destroy();
        super.onDestroy();
    }

    class Bridge {
        @JavascriptInterface public String query(String sql, String args) { return dict.query(sql, args); }

        @JavascriptInterface public String speak(String text, String lang, float rate) {
            if (!ttsReady) return "wait";
            int r = tts.setLanguage("de".equals(lang) ? Locale.GERMANY : Locale.FRANCE);
            if (r == TextToSpeech.LANG_MISSING_DATA || r == TextToSpeech.LANG_NOT_SUPPORTED) return "novoice";
            tts.setSpeechRate(rate);
            return tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, "u") == TextToSpeech.SUCCESS ? "ok" : "wait";
        }

        @JavascriptInterface public void hush() { tts.stop(); }

        @JavascriptInterface public void voiceSettings() { start(new Intent(TextToSpeech.Engine.ACTION_INSTALL_TTS_DATA)); }

        @JavascriptInterface public void open(String url) {
            if (url.startsWith("https://")) start(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
        }

        private void start(Intent i) {
            try { startActivity(i); } catch (RuntimeException e) { /* no app on this phone handles it */ }
        }
    }
}
