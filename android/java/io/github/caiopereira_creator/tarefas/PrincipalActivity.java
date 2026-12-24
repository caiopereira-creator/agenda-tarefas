package io.github.caiopereira_creator.tarefas;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.NotificationManager;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.graphics.Insets;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.PowerManager;
import android.os.SystemClock;
import android.provider.Settings;
import android.util.Log;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.window.OnBackInvokedCallback;
import android.window.OnBackInvokedDispatcher;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.lang.ref.WeakReference;

/** Mostra as telas do webapp (pasta web, copiada para dentro do APK) e liga elas ao Android pela Ponte. */
public final class PrincipalActivity extends Activity {
    private static final String ENDERECO = "https://appassets.androidplatform.net/"; // reservado pelo Google para arquivos de dentro do app
    private static final int PEDIDO_NOTIFICACAO = 1;
    private static final int PEDIDO_SONS = 2;
    private static final int SOM_DA_REUNIAO = 3;
    private static final int SOM_DA_IMPORTANTE = 4;
    private static final String LER_SONS = Build.VERSION.SDK_INT >= 33 ? Manifest.permission.READ_MEDIA_AUDIO : Manifest.permission.READ_EXTERNAL_STORAGE;
    private static WeakReference<PrincipalActivity> aberta = new WeakReference<>(null);

    private WebView web;
    private String toqueEmTroca;
    private Uri somEscolhido;
    private long pediuEm;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle guardado) {
        super.onCreate(guardado);
        Notificador.criarCanais(this);

        if ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) WebView.setWebContentsDebuggingEnabled(true); // só na versão de teste
        web = new WebView(this);
        web.setBackgroundColor(getColor(R.color.papel));
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        web.addJavascriptInterface(new Ponte(this), "Android");
        web.setWebViewClient(new Paginas());

        FrameLayout raiz = new FrameLayout(this);
        raiz.setBackgroundColor(getColor(R.color.papel));
        raiz.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(raiz);
        if (Build.VERSION.SDK_INT >= 35) {
            // Do Android 15 em diante o app desenha atrás das barras: recua para não ficar embaixo delas nem do teclado.
            getWindow().setNavigationBarContrastEnforced(false);
            raiz.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
                @Override public WindowInsets onApplyWindowInsets(View v, WindowInsets i) {
                    Insets x = i.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                    v.setPadding(x.left, x.top, x.right, x.bottom);
                    return WindowInsets.CONSUMED;
                }
            });
        }
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, new OnBackInvokedCallback() {
                @Override public void onBackInvoked() { voltar(); }
            });
        }
        web.loadUrl(ENDERECO + "index.html");
    }

    @Override
    protected void onResume() {
        super.onResume();
        aberta = new WeakReference<>(this);
        final Context c = getApplicationContext();
        Acoes.calarTudo(c); // abriu o app pelo aviso: já viu
        Sincronizador.FILA.execute(new Runnable() {
            @Override public void run() {
                SincroniaJob.garantir(c);
                Sincronizador.executar(c);
            }
        });
    }

    @Override
    protected void onDestroy() {
        super.onDestroy();
        if (aberta.get() == this) aberta.clear();
        web.destroy();
    }

    @Override
    public void onBackPressed() { // Android 12 ou mais antigo
        voltar();
    }

    private void voltar() {
        web.evaluateJavascript("!!(window.voltar && window.voltar())", new ValueCallback<String>() {
            @Override public void onReceiveValue(String tratou) {
                if (!"true".equals(tratou)) moveTaskToBack(true);
            }
        });
    }

    /** Pede para a tela se redesenhar com o que mudou por fora: sincronização, botão da notificação, permissão. */
    static void avisarTela() {
        PrincipalActivity a = aberta.get();
        if (a != null) a.rodar("window.mudouNoAndroid && window.mudouNoAndroid()");
    }

    void rodar(final String script) {
        runOnUiThread(new Runnable() {
            @Override public void run() {
                if (!isDestroyed()) web.evaluateJavascript(script, null);
            }
        });
    }

    // ---- escolha dos toques ----

    /** Abre a lista de sons de alarme do celular. */
    void trocarToque(String qual) {
        boolean reuniao = Toques.REUNIAO.equals(qual);
        try {
            startActivityForResult(new Intent(RingtoneManager.ACTION_RINGTONE_PICKER)
                    .putExtra(RingtoneManager.EXTRA_RINGTONE_TITLE, reuniao ? "Toque da reunião" : "Toque da tarefa importante")
                    .putExtra(RingtoneManager.EXTRA_RINGTONE_TYPE, RingtoneManager.TYPE_ALARM)
                    .putExtra(RingtoneManager.EXTRA_RINGTONE_DEFAULT_URI, Toques.padrao(this, qual))
                    .putExtra(RingtoneManager.EXTRA_RINGTONE_EXISTING_URI, Toques.atual(this, qual))
                    .putExtra(RingtoneManager.EXTRA_RINGTONE_SHOW_SILENT, false), reuniao ? SOM_DA_REUNIAO : SOM_DA_IMPORTANTE);
        } catch (ActivityNotFoundException erro) {
            dizer("Este celular não abriu a lista de sons.");
        }
    }

    @Override
    protected void onActivityResult(int pedido, int resultado, Intent dados) {
        super.onActivityResult(pedido, resultado, dados);
        if (pedido != SOM_DA_REUNIAO && pedido != SOM_DA_IMPORTANTE || resultado != RESULT_OK || dados == null) return;
        toqueEmTroca = pedido == SOM_DA_REUNIAO ? Toques.REUNIAO : Toques.IMPORTANTE;
        somEscolhido = dados.getParcelableExtra(RingtoneManager.EXTRA_RINGTONE_PICKED_URI);
        if (somEscolhido != null) guardarSom(true);
    }

    private void guardarSom(final boolean podePedir) {
        final Context c = getApplicationContext();
        final String qual = toqueEmTroca;
        final Uri som = somEscolhido;
        Sincronizador.FILA.execute(new Runnable() {
            @Override public void run() {
                try {
                    Toques.escolher(c, qual, som);
                    avisarTela();
                } catch (IOException | RuntimeException erro) {
                    Log.w("Tarefas", "Som não copiado: " + som, erro);
                    if (podePedir && checkSelfPermission(LER_SONS) != PackageManager.PERMISSION_GRANTED) pedirSons();
                    else dizer("Não consegui usar esse som. Escolha outro.");
                }
            }
        });
    }

    /** Música guardada no celular: o Android pede licença para ler. */
    private void pedirSons() {
        runOnUiThread(new Runnable() {
            @Override public void run() { requestPermissions(new String[]{LER_SONS}, PEDIDO_SONS); }
        });
    }

    private void dizer(String texto) {
        rodar("window.recadoDoAndroid && window.recadoDoAndroid(" + JSONObject.quote(texto) + ")");
    }

    // ---- permissões ----

    static boolean notificacoesLiberadas(Context c) {
        return c.getSystemService(NotificationManager.class).areNotificationsEnabled();
    }

    static boolean telaCheiaLiberada(Context c) {
        return Build.VERSION.SDK_INT < 34 || c.getSystemService(NotificationManager.class).canUseFullScreenIntent();
    }

    static boolean bateriaLiberada(Context c) {
        return c.getSystemService(PowerManager.class).isIgnoringBatteryOptimizations(c.getPackageName());
    }

    @SuppressLint("BatteryLife")
    void liberar(String qual) {
        Uri pacote = Uri.parse("package:" + getPackageName());
        switch (qual) {
            case "notificacoes":
                if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                    pediuEm = SystemClock.elapsedRealtime();
                    requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, PEDIDO_NOTIFICACAO);
                } else {
                    abrirAjusteDeNotificacoes();
                }
                break;
            case "telaCheia":
                if (Build.VERSION.SDK_INT >= 34) abrir(new Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, pacote));
                break;
            case "bateria":
                abrir(new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, pacote));
                break;
            case "app":
                abrirDetalhes();
                break;
            case "sobrepor":
                abrir(new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, pacote));
                break;
            case "xiaomiTela":
                abrir(Xiaomi.outrasPermissoes(this));
                break;
            case "xiaomiInicio":
                abrir(Xiaomi.telaDeInicio());
                break;
            default:
        }
    }

    @Override
    public void onRequestPermissionsResult(int pedido, String[] permissoes, int[] respostas) {
        super.onRequestPermissionsResult(pedido, permissoes, respostas);
        if (pedido == PEDIDO_SONS) {
            guardarSom(false);
            return;
        }
        boolean negou = respostas.length > 0 && respostas[0] != PackageManager.PERMISSION_GRANTED;
        // Resposta imediata quer dizer que o Android nem perguntou, porque já foi negada antes: só resta o ajuste do celular.
        if (negou && SystemClock.elapsedRealtime() - pediuEm < 500) abrirAjusteDeNotificacoes();
        avisarTela();
    }

    private void abrirAjusteDeNotificacoes() {
        abrir(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName()));
    }

    private void abrir(Intent i) {
        try {
            startActivity(i);
        } catch (ActivityNotFoundException | SecurityException e) { // celular sem essa tela: abre os ajustes do app
            abrirDetalhes();
        }
    }

    private void abrirDetalhes() {
        startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName())));
    }

    /** Entrega os arquivos de dentro do APK e não deixa a tela sair deles. */
    private final class Paginas extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest pedido) {
            String url = pedido.getUrl().toString();
            if (!url.startsWith(ENDERECO)) return null;
            String caminho = pedido.getUrl().getPath().substring(1);
            try {
                return new WebResourceResponse(tipo(caminho), "utf-8", getAssets().open("web/" + caminho));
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
            recreate(); // o Android encerrou o navegador interno por falta de memória
            return true;
        }

        private String tipo(String caminho) {
            if (caminho.endsWith(".html")) return "text/html";
            if (caminho.endsWith(".js")) return "text/javascript";
            if (caminho.endsWith(".css")) return "text/css";
            if (caminho.endsWith(".svg")) return "image/svg+xml";
            if (caminho.endsWith(".png")) return "image/png";
            return "application/json";
        }
    }
}
