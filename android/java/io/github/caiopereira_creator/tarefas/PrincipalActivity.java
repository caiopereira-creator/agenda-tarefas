package io.github.caiopereira_creator.tarefas;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.NotificationManager;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ShortcutInfo;
import android.content.pm.ShortcutManager;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.PowerManager;
import android.os.SystemClock;
import android.provider.Settings;
import android.util.Log;
import android.view.inputmethod.InputMethodManager;
import android.webkit.ValueCallback;
import android.widget.Toast;
import android.window.OnBackInvokedCallback;
import android.window.OnBackInvokedDispatcher;

import org.json.JSONObject;

import java.io.IOException;

/** O app: as telas do webapp, a escolha dos toques, o atalho da tela inicial e as permissões. */
public final class PrincipalActivity extends Activity {
    static final String ANOTAR = "io.github.caiopereira_creator.tarefas.ANOTAR";     // o atalho da tela inicial (res/xml/atalhos.xml)
    static final String ESCOLHER = "io.github.caiopereira_creator.tarefas.ESCOLHER"; // o aviso das 8h de quem ficou dias sem usar
    private static final String ATALHO = "anotar";
    private static final int PEDIDO_NOTIFICACAO = 1;
    private static final int PEDIDO_SONS = 2;
    private static final int SOM_DA_REUNIAO = 3;
    private static final int SOM_DA_IMPORTANTE = 4;
    private static final String LER_SONS = Build.VERSION.SDK_INT >= 33 ? Manifest.permission.READ_MEDIA_AUDIO : Manifest.permission.READ_EXTERNAL_STORAGE;

    private Telas telas;
    private String toqueEmTroca;
    private Uri somEscolhido;
    private long pediuEm;
    private boolean foiLiberarAtalho;

    @Override
    protected void onCreate(Bundle guardado) {
        super.onCreate(guardado);
        Notificador.criarCanais(this);

        telas = new Telas(this);
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, new OnBackInvokedCallback() {
                @Override public void onBackInvoked() { voltar(); }
            });
        }
        if (guardado == null) atender(getIntent());
    }

    @Override
    protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        atender(i);
    }

    private void atender(Intent i) {
        if (ANOTAR.equals(i.getAction())) {
            telas.web.requestFocus();
            telas.rodarQuandoAbrir("window.anotarAgora()");
            mostrarTeclado(20);
        } else if (ESCOLHER.equals(i.getAction())) {
            telas.rodarQuandoAbrir("window.escolherAgora()");
        }
    }

    /**
     * O teclado só abre com o foco no campo. A página pode ainda estar abrindo, e o Android às vezes devolve o foco
     * ao primeiro botão dela: insiste um pouco.
     */
    private void mostrarTeclado(final int vezes) {
        telas.web.postDelayed(new Runnable() {
            @Override public void run() {
                if (isDestroyed() || vezes == 0) return;
                String focar = "(function () { var campo = document.getElementById('anotar-texto'); campo.focus(); return document.activeElement === campo; })()";
                telas.web.evaluateJavascript(focar, new ValueCallback<String>() {
                    @Override public void onReceiveValue(String noCampo) {
                        if (!"true".equals(noCampo) || !getSystemService(InputMethodManager.class).showSoftInput(telas.web, 0)) mostrarTeclado(vezes - 1);
                    }
                });
            }
        }, 300);
    }

    @Override
    protected void onResume() {
        super.onResume();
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
        telas.fechar();
    }

    @Override
    public void onBackPressed() { // Android 12 ou mais antigo
        voltar();
    }

    private void voltar() {
        telas.web.evaluateJavascript("!!(window.voltar && window.voltar())", new ValueCallback<String>() {
            @Override public void onReceiveValue(String tratou) {
                if (!"true".equals(tratou)) moveTaskToBack(true);
            }
        });
    }

    // ---- atalho Anotar na tela inicial ----

    static boolean temAtalho(Context c) {
        for (ShortcutInfo a : c.getSystemService(ShortcutManager.class).getPinnedShortcuts()) if (ATALHO.equals(a.getId()) && a.isEnabled()) return true;
        return false;
    }

    /** O Android pergunta antes de pôr. Nos Xiaomi é preciso liberar isso primeiro; na segunda vez tenta de qualquer jeito. */
    void criarAtalho() {
        ShortcutManager atalhos = getSystemService(ShortcutManager.class);
        if (!foiLiberarAtalho && !Xiaomi.poeAtalho(this)) {
            foiLiberarAtalho = true;
            abrir(Xiaomi.outrasPermissoes(this));
            Toast.makeText(this, "Libere “Atalhos da tela inicial”, volte e toque de novo.", Toast.LENGTH_LONG).show();
        } else if (!atalhos.isRequestPinShortcutSupported() || !atalhos.requestPinShortcut(new ShortcutInfo.Builder(this, ATALHO).build(), null)) {
            dizer("Segure o ícone do app na tela inicial e arraste Anotar para fora.");
        }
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
                    Telas.avisar();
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
        telas.rodar("window.recadoDoAndroid && window.recadoDoAndroid(" + JSONObject.quote(texto) + ")");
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
        Telas.avisar();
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
}
