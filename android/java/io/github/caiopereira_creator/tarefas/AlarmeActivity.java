package io.github.caiopereira_creator.tarefas;

import android.app.Activity;
import android.app.KeyguardManager;
import android.content.Intent;
import android.graphics.Insets;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.content.res.ColorStateList;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.text.TextUtils;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import java.lang.ref.WeakReference;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import org.json.JSONObject;

/**
 * Aparece por cima da tela de bloqueio dizendo qual é a tarefa ou reunião. É o bloco da agenda em tela cheia:
 * tarefa na cor da importância, reunião em roxo. Se mais de um aviso chega junto, dividem a tela.
 */
public final class AlarmeActivity extends Activity implements SensorEventListener {
    private static final long ACESA_ALTA = 60_000L;
    private static final long ACESA_OUTRAS = 20_000L;
    private static final long JUNTOS = 10_000L;
    private static final long SUSTO = 800L;
    private static WeakReference<AlarmeActivity> aberta = new WeakReference<>(null);
    private static final Map<String, Bundle> chegando = new LinkedHashMap<>(); // avisos que acabaram de sair

    private final Map<String, Bundle> avisos = new LinkedHashMap<>();
    private final Map<String, TextView> faltas = new LinkedHashMap<>();
    private final Handler relogio = new Handler(Looper.getMainLooper());
    private final Runnable apagar = new Runnable() {
        @Override public void run() { fechar(); }
    };
    private final Runnable passarTempo = new Runnable() {
        @Override public void run() {
            for (Map.Entry<String, TextView> f : faltas.entrySet()) f.getValue().setText(textoFalta(avisos.get(f.getKey())));
            relogio.postDelayed(this, 5_000L);
        }
    };
    private LinearLayout blocos;
    private LinearLayout rodape; // com mais de um aviso, o Fechar vale para todos e fica sempre à vista
    private int recuoAlto;
    private int recuoBaixo;
    private SensorManager sensores;
    private boolean visivel;
    private long apareceu;
    private boolean noBolso;
    private long tocouNoBolso = -5_000L;

    @Override
    protected void onCreate(Bundle guardado) {
        super.onCreate(guardado);
        if (Build.VERSION.SDK_INT >= 27) {
            setShowWhenLocked(true);
            setTurnScreenOn(true);
        } else {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
        }
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        blocos = new LinearLayout(this);
        blocos.setOrientation(LinearLayout.VERTICAL);
        ScrollView rolagem = new ScrollView(this);
        rolagem.setFillViewport(true);
        rolagem.addView(blocos, new ScrollView.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        rodape = new LinearLayout(this);
        rodape.setBackgroundColor(0xffffffff);
        LinearLayout raiz = new LinearLayout(this);
        raiz.setOrientation(LinearLayout.VERTICAL);
        raiz.addView(rolagem, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        raiz.addView(rodape, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        setContentView(raiz);
        raiz.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
            @Override public WindowInsets onApplyWindowInsets(View v, WindowInsets i) {
                int alto;
                int baixo;
                if (Build.VERSION.SDK_INT >= 30) {
                    Insets x = i.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                    alto = x.top;
                    baixo = x.bottom;
                } else {
                    alto = i.getSystemWindowInsetTop();
                    baixo = i.getSystemWindowInsetBottom();
                }
                if (alto != recuoAlto || baixo != recuoBaixo) {
                    recuoAlto = alto;
                    recuoBaixo = baixo;
                    desenhar();
                }
                return i;
            }
        });

        sensores = getSystemService(SensorManager.class);
        aberta = new WeakReference<>(this);
        receber(getIntent());
    }

    @Override
    protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        receber(i);
    }

    private void receber(Intent i) {
        Bundle a = i.getExtras();
        if (a != null && a.getString("id") != null) avisos.put(a.getString("id"), a);
        mostrar();
    }

    private void mostrar() {
        // Quando dois avisos saem juntos, o Android às vezes só abre a tela para um: o outro entra por aqui.
        synchronized (chegando) {
            for (Bundle outro : chegando.values()) {
                if (System.currentTimeMillis() - outro.getLong("avisado") < JUNTOS) avisos.put(outro.getString("id"), outro);
            }
            chegando.clear();
        }
        tirarResolvidos();
        if (avisos.isEmpty()) {
            finishAndRemoveTask();
            return;
        }
        desenhar();
        contarTempo();
        if (visivel) {
            apareceu = SystemClock.elapsedRealtime();
            assentar();
        }
    }

    @Override
    public void onWindowFocusChanged(boolean temFoco) {
        super.onWindowFocusChanged(temFoco);
        if (temFoco) apareceu = SystemClock.elapsedRealtime();
    }

    /** Com esta tela aberta, o aviso flutuante só atrapalharia: fica a notificação comum embaixo. */
    private void assentar() {
        Agendador.tocarComTela(this);
        for (String id : avisos.keySet()) Notificador.silenciar(this, id);
    }

    @Override
    protected void onResume() {
        super.onResume();
        visivel = true;
        assentar();
        Sensor s = sensores.getDefaultSensor(Sensor.TYPE_PROXIMITY);
        if (s != null) sensores.registerListener(this, s, SensorManager.SENSOR_DELAY_NORMAL);
        relogio.post(passarTempo);
    }

    @Override
    protected void onPause() {
        super.onPause();
        visivel = false;
        sensores.unregisterListener(this);
        noBolso = false;
        relogio.removeCallbacks(passarTempo);
    }

    @Override
    protected void onDestroy() {
        super.onDestroy();
        relogio.removeCallbacksAndMessages(null);
        if (aberta.get() == this) aberta.clear();
        if (isFinishing()) calar(); // botão voltar
    }

    @Override
    protected void onUserLeaveHint() { // botão início
        calar();
    }

    /** Já viu: para o som e deixa a notificação. */
    private void calar() {
        for (String id : avisos.keySet()) Acoes.calar(this, id);
    }

    private void fechar() {
        calar();
        avisos.clear(); // um aviso novo da mesma tarefa, chegando agora, não pode ser calado no fim desta tela
        finishAndRemoveTask();
    }

    @Override
    public void onUserInteraction() {
        contarTempo();
    }

    /** Depois de um tempo a tela se apaga sozinha; a notificação continua no bloqueio. */
    private void contarTempo() {
        long tempo = ACESA_OUTRAS;
        for (Bundle a : avisos.values()) if (a.getBoolean("reuniao") || "alta".equals(a.getString("importancia"))) tempo = ACESA_ALTA;
        relogio.removeCallbacks(apagar);
        relogio.postDelayed(apagar, tempo);
    }

    /** Como em todo despertador, o botão de volume para o som. */
    @Override
    public boolean onKeyDown(int tecla, KeyEvent e) {
        if (tecla == KeyEvent.KEYCODE_VOLUME_DOWN || tecla == KeyEvent.KEYCODE_VOLUME_UP) {
            calar();
            return true;
        }
        return super.onKeyDown(tecla, e);
    }

    // A tela não pode concluir uma tarefa sem querer: no bolso só vale o segundo toque e, com o celular em uso,
    // o que a pessoa já ia tocar quando ela apareceu não conta.
    @Override
    public void onSensorChanged(SensorEvent e) {
        noBolso = e.values[0] < Math.min(5f, e.sensor.getMaximumRange());
    }

    @Override
    public void onAccuracyChanged(Sensor s, int precisao) {}

    // ---- chamados de fora ----

    static void chegou(Bundle aviso) {
        synchronized (chegando) { chegando.put(aviso.getString("id"), aviso); }
        final AlarmeActivity a = aberta.get();
        if (a == null) return;
        a.runOnUiThread(new Runnable() {
            @Override public void run() {
                if (!a.isFinishing()) a.mostrar();
            }
        });
    }

    /** Tira da tela as tarefas que já foram resolvidas por outro caminho. */
    static void conferir() {
        final AlarmeActivity a = aberta.get();
        if (a == null) return;
        a.runOnUiThread(new Runnable() {
            @Override public void run() {
                if (a.tirarResolvidos()) a.redesenharOuFechar();
            }
        });
    }

    static void tirar(final String id) {
        final AlarmeActivity a = aberta.get();
        if (a == null) return;
        a.runOnUiThread(new Runnable() {
            @Override public void run() {
                if (a.avisos.remove(id) != null) a.redesenharOuFechar();
            }
        });
    }

    private boolean tirarResolvidos() {
        boolean tirou = false;
        synchronized (Armazem.TRAVA) {
            JSONObject e = Armazem.abrir(this);
            Set<String> feitas = Armazem.feitas(e);
            for (String id : new ArrayList<>(avisos.keySet())) {
                if (Tarefa.TESTE.equals(id)) continue;
                Tarefa t = Armazem.tarefa(e, id);
                if (t == null || !Planejador.pendente(t, LocalDate.parse(avisos.get(id).getString("dia")), feitas)) {
                    avisos.remove(id);
                    tirou = true;
                }
            }
        }
        return tirou;
    }

    private void redesenharOuFechar() {
        if (avisos.isEmpty()) finishAndRemoveTask();
        else desenhar();
    }

    /** Pede o desbloqueio do celular e abre o link. Se a pessoa desistir de desbloquear, a tela continua aqui. */
    private void entrar(final Bundle a) {
        Acoes.calar(this, a.getString("id"));
        relogio.removeCallbacks(apagar);
        relogio.postDelayed(apagar, ACESA_ALTA);
        final Runnable abrir = new Runnable() {
            @Override public void run() {
                Links.abrir(AlarmeActivity.this, a.getString("link"));
                Acoes.concluir(AlarmeActivity.this, a.getString("id"), a.getString("dia"));
            }
        };
        KeyguardManager bloqueio = getSystemService(KeyguardManager.class);
        if (!bloqueio.isKeyguardLocked()) {
            abrir.run();
            return;
        }
        bloqueio.requestDismissKeyguard(this, new KeyguardManager.KeyguardDismissCallback() {
            @Override public void onDismissSucceeded() { abrir.run(); }
        });
    }

    // ---- desenho ----

    private void desenhar() {
        blocos.removeAllViews();
        rodape.removeAllViews();
        faltas.clear();
        boolean juntos = avisos.size() > 1;
        for (Bundle a : avisos.values()) {
            LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
            blocos.addView(bloco(a, blocos.getChildCount() == 0 ? recuoAlto : 0, juntos ? 0 : recuoBaixo), p);
        }
        if (juntos) {
            Button fechar = botao("Fechar", 0, getColor(R.color.tinta), 0);
            fechar.setOnClickListener(new Toque() {
                @Override void tocar() { fechar(); }
            });
            rodape.addView(fechar, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(64)));
        }
        rodape.setPadding(0, 0, 0, juntos ? recuoBaixo : 0);
        // Ícones escuros nas barras do celular quando o bloco embaixo delas é claro.
        List<Bundle> lista = new ArrayList<>(avisos.values());
        int barras = View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION;
        if (!lista.get(0).getBoolean("reuniao")) barras |= View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
        if (juntos || !lista.get(0).getBoolean("reuniao")) barras |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
        getWindow().getDecorView().setSystemUiVisibility(barras);
    }

    private View bloco(final Bundle a, int alto, int baixo) {
        final String id = a.getString("id");
        String importancia = a.getString("importancia");
        boolean reuniao = a.getBoolean("reuniao");
        int aperto = Math.min(avisos.size(), 3) - 1; // 0 sozinho, 1 dois juntos, 2 três ou mais: aí o horário vai para a linha de cima
        int tinta = reuniao ? 0xffffffff : getColor(R.color.tinta);
        int apoio = reuniao ? getColor(R.color.no_roxo) : getColor(R.color.apoio);

        LinearLayout v = new LinearLayout(this);
        v.setOrientation(LinearLayout.VERTICAL);
        v.setGravity(Gravity.CENTER_VERTICAL);
        v.setBackgroundColor(getColor(reuniao ? R.color.roxo : "alta".equals(importancia) ? R.color.alta_fundo : "media".equals(importancia) ? R.color.media_fundo : R.color.baixa_fundo));
        v.setPadding(dp(aperto == 2 ? 20 : 28), alto + dp(aperto == 2 ? 14 : 24), dp(aperto == 2 ? 20 : 28), baixo + dp(aperto == 2 ? 14 : 20));

        String tipo = a.getString("tipo");
        boolean cobrar = Aviso.COBRAR.equals(tipo) || Aviso.COBRAR_NO_DIA.equals(tipo);
        boolean prazo = Aviso.PRAZO.equals(tipo) || Aviso.PRAZO_DO_DIA.equals(tipo);
        String quando = noDia(a) ? "Hoje" : a.getString("hora");
        TextView oque = texto((reuniao ? "Reunião" : cobrar ? "Cobrar de novo" : prazo ? "Prazo" : "Tarefa") + (aperto < 2 ? "" : noDia(a) ? " hoje" : " às " + quando), aperto == 2 ? 16 : 18, true, apoio);
        if (!reuniao) {
            GradientDrawable cor = new GradientDrawable();
            cor.setShape(GradientDrawable.OVAL);
            cor.setColor(getColor(Notificador.cor(importancia)));
            cor.setSize(dp(16), dp(16));
            oque.setCompoundDrawablesRelativeWithIntrinsicBounds(cor, null, null, null);
            oque.setCompoundDrawablePadding(dp(8));
        }
        v.addView(oque);
        if (aperto < 2) {
            TextView hora = texto(quando, aperto == 0 ? 88 : 56, true, tinta);
            hora.setLetterSpacing(-0.03f);
            hora.setIncludeFontPadding(false);
            v.addView(hora, comMargem(dp(4)));
        }
        TextView titulo = texto(a.getString("titulo"), aperto == 0 ? 30 : aperto == 1 ? 23 : 20, true, tinta);
        titulo.setMaxLines(aperto == 0 ? 6 : aperto == 1 ? 3 : 2);
        titulo.setEllipsize(TextUtils.TruncateAt.END);
        v.addView(titulo, comMargem(dp(4)));
        if (!noDia(a)) {
            TextView falta = texto(textoFalta(a), aperto == 2 ? 16 : 19, false, apoio);
            faltas.put(id, falta);
            v.addView(falta, comMargem(dp(aperto == 2 ? 2 : 8)));
        }
        String detalhe = Notificador.detalhe(a, "");
        if (!detalhe.isEmpty()) v.addView(texto(detalhe, aperto == 2 ? 16 : 19, true, tinta), comMargem(dp(aperto == 2 ? 2 : 4)));

        boolean temLink = Links.serve(a.getString("link"));
        Button principal = botao(temLink ? "Entrar" : "Concluir", getColor(reuniao ? R.color.entrar : R.color.acao), reuniao ? getColor(R.color.no_entrar) : 0xffffffff, 0);
        principal.setOnClickListener(temLink ? new Toque() {
            @Override void tocar() { entrar(a); }
        } : new Toque() {
            @Override void tocar() { Acoes.concluir(AlarmeActivity.this, id, a.getString("dia")); }
        });
        Button adiar = botao("Adiar 10 min", reuniao ? 0 : 0xffffffff, tinta, reuniao ? 0x99ffffff : getColor(R.color.contorno));
        adiar.setOnClickListener(new Toque() {
            @Override void tocar() {
                Acoes.adiar(AlarmeActivity.this, a);
                avisos.remove(id);
                redesenharOuFechar();
            }
        });
        LinearLayout botoes = new LinearLayout(this);
        LinearLayout.LayoutParams metade = new LinearLayout.LayoutParams(0, dp(aperto == 2 ? 50 : 60), 1f);
        LinearLayout.LayoutParams outraMetade = new LinearLayout.LayoutParams(0, dp(aperto == 2 ? 50 : 60), 1f);
        outraMetade.leftMargin = dp(12);
        botoes.addView(principal, metade);
        botoes.addView(adiar, outraMetade);
        v.addView(botoes, comMargem(dp(aperto == 0 ? 32 : aperto == 1 ? 16 : 10)));
        if (aperto > 0) return v;
        Button fechar = botao("Fechar", 0, apoio, 0);
        fechar.setOnClickListener(new Toque() {
            @Override void tocar() { fechar(); }
        });
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(52));
        p.topMargin = dp(4);
        v.addView(fechar, p);
        return v;
    }

    private abstract class Toque implements View.OnClickListener {
        abstract void tocar();
        @Override public void onClick(View v) {
            long agora = SystemClock.elapsedRealtime();
            if (agora - apareceu < SUSTO) return;
            boolean segundo = agora - tocouNoBolso < 5_000L;
            tocouNoBolso = agora;
            if (!noBolso || segundo) tocar();
        }
    }

    private static String textoFalta(Bundle a) {
        long falta = Math.round((a.getLong("evento") - System.currentTimeMillis()) / 60000.0);
        String quando = falta > 1 ? "Faltam " + falta + " minutos" : falta == 1 ? "Falta 1 minuto" : falta == 0 ? "É agora" : "Já passou do horário";
        return quando + (a.getBoolean("prazoHoje") ? ". O prazo é hoje" : "");
    }

    /** Tarefa, prazo ou cobrança que só tem o dia. */
    private static boolean noDia(Bundle a) {
        String tipo = a.getString("tipo");
        return Aviso.NO_DIA.equals(tipo) || Aviso.PRAZO_DO_DIA.equals(tipo) || Aviso.COBRAR_NO_DIA.equals(tipo);
    }

    private TextView texto(String s, int tamanho, boolean forte, int cor) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextSize(TypedValue.COMPLEX_UNIT_SP, tamanho);
        t.setTextColor(cor);
        t.setTypeface(forte ? Typeface.DEFAULT_BOLD : Typeface.DEFAULT);
        return t;
    }

    private Button botao(String s, int fundo, int corTexto, int borda) {
        Button b = new Button(this);
        b.setText(s);
        b.setAllCaps(false);
        b.setTextSize(TypedValue.COMPLEX_UNIT_SP, 18);
        b.setTextColor(corTexto);
        b.setTypeface(Typeface.DEFAULT_BOLD);
        b.setPadding(dp(6), 0, dp(6), 0);
        b.setStateListAnimator(null);
        GradientDrawable forma = new GradientDrawable();
        forma.setColor(fundo);
        forma.setCornerRadius(dp(14));
        if (borda != 0) forma.setStroke(dp(1), borda);
        b.setBackground(new RippleDrawable(ColorStateList.valueOf(0x44888888), forma, null));
        return b;
    }

    private LinearLayout.LayoutParams comMargem(int alto) {
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        p.topMargin = alto;
        return p;
    }

    private int dp(int v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }
}
