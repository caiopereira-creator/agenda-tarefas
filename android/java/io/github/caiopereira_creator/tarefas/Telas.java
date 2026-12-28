package io.github.caiopereira_creator.tarefas;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.pm.ApplicationInfo;
import android.graphics.Insets;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;

/**
 * As telas do webapp (pasta web, copiada para dentro do APK) num navegador que só abre esses arquivos, ligadas ao Android
 * pela Ponte. O app inteiro usa em PrincipalActivity; a parada e o Cobrar agora, por cima do bloqueio, em RespostaActivity.
 */
final class Telas extends WebViewClient {
    private static final String ENDERECO = "https://appassets.androidplatform.net/"; // reservado pelo Google para arquivos de dentro do app
    private static final List<Telas> abertas = new ArrayList<>(); // só na linha principal

    final WebView web;
    private final Activity dona;
    private final FrameLayout raiz;
    private boolean pronta;
    private String depois; // o que rodar assim que a página abrir

    @SuppressLint("SetJavaScriptEnabled")
    Telas(Activity dona) {
        this.dona = dona;
        if ((dona.getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) WebView.setWebContentsDebuggingEnabled(true); // só na versão de teste
        web = new WebView(dona);
        web.setBackgroundColor(dona.getColor(R.color.papel));
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        web.addJavascriptInterface(new Ponte(dona, this), "Android");
        web.setWebViewClient(this);

        raiz = new FrameLayout(dona);
        raiz.setBackgroundColor(dona.getColor(R.color.papel));
        raiz.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        dona.setContentView(raiz);
        if (Build.VERSION.SDK_INT >= 35) {
            // Do Android 15 em diante o app desenha atrás das barras: recua para não ficar embaixo delas nem do teclado.
            dona.getWindow().setNavigationBarContrastEnforced(false);
            raiz.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
                @Override public WindowInsets onApplyWindowInsets(View v, WindowInsets i) {
                    Insets x = i.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                    v.setPadding(x.left, x.top, x.right, x.bottom);
                    return WindowInsets.CONSUMED;
                }
            });
        }
        abertas.add(this);
        abrir();
    }

    void abrir() {
        pronta = false;
        web.loadUrl(ENDERECO + "index.html");
    }

    void fechar() {
        abertas.remove(this);
        web.destroy();
    }

    /** Pede para as telas abertas se redesenharem com o que mudou por fora: sincronização, botão da notificação, permissão. */
    static void avisar() {
        new Handler(Looper.getMainLooper()).post(new Runnable() {
            @Override public void run() {
                for (Telas t : abertas) t.rodar("window.mudouNoAndroid && window.mudouNoAndroid()");
            }
        });
    }

    void rodar(final String script) {
        dona.runOnUiThread(new Runnable() {
            @Override public void run() {
                if (!dona.isDestroyed()) web.evaluateJavascript(script, null);
            }
        });
    }

    /** Roda agora ou, se a página ainda está abrindo, quando ela terminar. */
    void rodarQuandoAbrir(String script) {
        if (pronta) rodar(script);
        else depois = script;
    }

    /** A cor de quem está na tela vai até embaixo das barras do celular. */
    void pintar(final int cor) {
        dona.runOnUiThread(new Runnable() {
            @Override public void run() {
                raiz.setBackgroundColor(cor);
                dona.getWindow().setStatusBarColor(cor);
                dona.getWindow().setNavigationBarColor(cor);
            }
        });
    }

    @Override
    public void onPageFinished(WebView v, String url) {
        pronta = true;
        if (depois != null) rodar(depois);
        depois = null;
    }

    @Override
    public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest pedido) {
        String url = pedido.getUrl().toString();
        if (!url.startsWith(ENDERECO)) return null;
        String caminho = pedido.getUrl().getPath().substring(1);
        try {
            return new WebResourceResponse(tipo(caminho), "utf-8", dona.getAssets().open("web/" + caminho));
        } catch (IOException e) {
            return new WebResourceResponse("text/plain", "utf-8", 404, "Nao encontrado", null, new ByteArrayInputStream(new byte[0]));
        }
    }

    @Override
    public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest pedido) {
        return !pedido.getUrl().toString().startsWith(ENDERECO);
    }

    @Override
    public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail detalhe) {
        dona.recreate(); // o Android encerrou o navegador interno por falta de memória
        return true;
    }

    private static String tipo(String caminho) {
        if (caminho.endsWith(".html")) return "text/html";
        if (caminho.endsWith(".js")) return "text/javascript";
        if (caminho.endsWith(".css")) return "text/css";
        if (caminho.endsWith(".svg")) return "image/svg+xml";
        if (caminho.endsWith(".png")) return "image/png";
        return "application/json";
    }
}
