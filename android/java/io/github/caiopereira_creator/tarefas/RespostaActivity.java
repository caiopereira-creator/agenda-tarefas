package io.github.caiopereira_creator.tarefas;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.MotionEvent;
import android.webkit.ValueCallback;
import android.window.OnBackInvokedCallback;
import android.window.OnBackInvokedDispatcher;

import org.json.JSONException;
import org.json.JSONObject;

/**
 * Responder sem abrir o app, também por cima do bloqueio: a parada, uma tarefa por vez, ou o Cobrar agora de uma tarefa.
 * As telas são as do webapp, que perguntam aqui o que é para responder.
 */
public final class RespostaActivity extends TelaDeAlarme {
    private static final String COBRAR = "cobrar"; // o id da tarefa; sem ele, é a parada
    private static final long ACESA = 60_000L;
    private static final long ESCOLHENDO = 180_000L; // depois do primeiro toque: a pessoa pode estar escolhendo o dia

    private Telas telas;
    private String cobrar;
    private boolean ignorar; // o toque que começou cedo demais
    private boolean mexeu;

    static Intent parada(Context c, Uri chave) {
        return new Intent(c, RespostaActivity.class).setData(chave).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_NO_USER_ACTION);
    }

    static Intent cobrar(Context c, String id) {
        return new Intent(c, RespostaActivity.class).setData(Uri.parse("cobrar:" + Uri.encode(id))).putExtra(COBRAR, id).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
    }

    @Override
    protected void onCreate(Bundle guardado) {
        super.onCreate(guardado);
        cobrar = getIntent().getStringExtra(COBRAR);
        telas = new Telas(this);
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, new OnBackInvokedCallback() {
                @Override public void onBackInvoked() { voltar(); }
            });
        }
        contarTempo();
    }

    @Override
    protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        setIntent(i);
        cobrar = i.getStringExtra(COBRAR);
        mexeu = false;
        telas.abrir();
        contarTempo();
    }

    /** { cobrar: id } ou { parada: a última que tocou }. */
    String pedido() {
        try {
            if (cobrar != null) return new JSONObject().put("cobrar", cobrar).toString();
            synchronized (Armazem.TRAVA) {
                return new JSONObject().put("parada", Armazem.abrir(this).optJSONObject("parada")).toString();
            }
        } catch (JSONException erro) {
            throw new IllegalStateException(erro);
        }
    }

    void respondeu() {
        runOnUiThread(new Runnable() {
            @Override public void run() { finishAndRemoveTask(); }
        });
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (cobrar != null) return;
        // Com esta tela aberta, o aviso flutuante só atrapalharia: fica a notificação comum embaixo.
        Agendador.tocarComTela(this);
        Notificador.silenciar(this, Parada.AVISO);
    }

    @Override
    protected void onDestroy() {
        super.onDestroy();
        telas.fechar();
    }

    @Override
    void calar() {
        Acoes.calarTudo(this);
    }

    @Override
    void acabouOTempo() {
        finishAndRemoveTask();
    }

    @Override
    long tempoAcesa() {
        return mexeu ? ESCOLHENDO : ACESA;
    }

    @Override
    public void onUserInteraction() {
        mexeu = true;
        super.onUserInteraction();
    }

    @Override
    public boolean dispatchTouchEvent(MotionEvent e) {
        if (e.getActionMasked() == MotionEvent.ACTION_DOWN) ignorar = !valeOToque();
        return ignorar || super.dispatchTouchEvent(e);
    }

    @Override
    public void onBackPressed() { // Android 12 ou mais antigo
        voltar();
    }

    /** O mesmo que fechar: o que ficou sem resposta volta na próxima parada. */
    private void voltar() {
        telas.web.evaluateJavascript("!!(window.voltar && window.voltar())", new ValueCallback<String>() {
            @Override public void onReceiveValue(String tratou) {
                if (!"true".equals(tratou)) finishAndRemoveTask();
            }
        });
    }
}
