package io.github.caiopereira_creator.tarefas;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Canvas;
import android.graphics.ColorFilter;
import android.graphics.Insets;
import android.graphics.Paint;
import android.graphics.PixelFormat;
import android.graphics.RectF;
import android.graphics.Typeface;
import android.graphics.drawable.Drawable;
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
import java.util.Map;
import java.util.Set;

import org.json.JSONObject;

/**
 * Aparece por cima da tela de bloqueio dizendo qual é a tarefa. A tela inteira vira a placa da
 * importância: vermelha, amarela ou verde. Se dois avisos chegam juntos, cada um ganha a sua placa.
 */
public final class AlarmeActivity extends Activity implements SensorEventListener {
    private static final long ACESA_ALTA = 60_000L;
    private static final long ACESA_OUTRAS = 20_000L;
    private static WeakReference<AlarmeActivity> aberta = new WeakReference<>(null);

    private final Map<String, Bundle> avisos = new LinkedHashMap<>();
    private final Map<String, TextView> faltas = new LinkedHashMap<>();
    private final Handler relogio = new Handler(Looper.getMainLooper());
    private final Runnable apagar = new Runnable() {
        @Override public void run() { finishAndRemoveTask(); }
    };
    private final Runnable passarTempo = new Runnable() {
        @Override public void run() {
            for (Map.Entry<String, TextView> f : faltas.entrySet()) f.getValue().setText(textoFalta(avisos.get(f.getKey())));
            relogio.postDelayed(this, 5_000L);
        }
    };
    private LinearLayout placas;
    private Typeface fonte;
    private int recuoAlto;
    private int recuoBaixo;
    private SensorManager sensores;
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
        fonte = getResources().getFont(R.font.overpass);

        placas = new LinearLayout(this);
        placas.setOrientation(LinearLayout.VERTICAL);
        ScrollView rolagem = new ScrollView(this);
        rolagem.setFillViewport(true);
        rolagem.addView(placas, new ScrollView.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(rolagem);
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
        } else {
            rolagem.setSystemUiVisibility(View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
        }
        rolagem.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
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
        tirarResolvidos();
        if (avisos.isEmpty()) {
            finishAndRemoveTask();
            return;
        }
        desenhar();
        contarTempo();
    }

    @Override
    protected void onResume() {
        super.onResume();
        Sensor s = sensores.getDefaultSensor(Sensor.TYPE_PROXIMITY);
        if (s != null) sensores.registerListener(this, s, SensorManager.SENSOR_DELAY_NORMAL);
        relogio.post(passarTempo);
    }

    @Override
    protected void onPause() {
        super.onPause();
        sensores.unregisterListener(this);
        noBolso = false;
        relogio.removeCallbacks(passarTempo);
    }

    @Override
    protected void onDestroy() {
        super.onDestroy();
        relogio.removeCallbacksAndMessages(null);
        if (aberta.get() == this) aberta.clear();
    }

    @Override
    public void onUserInteraction() {
        contarTempo();
    }

    /** Depois de um tempo a tela se apaga sozinha; a notificação continua no bloqueio. */
    private void contarTempo() {
        long tempo = ACESA_OUTRAS;
        for (Bundle a : avisos.values()) if ("alta".equals(a.getString("importancia"))) tempo = ACESA_ALTA;
        relogio.removeCallbacks(apagar);
        relogio.postDelayed(apagar, tempo);
    }

    /** Como em todo despertador, o botão de volume para o som. */
    @Override
    public boolean onKeyDown(int tecla, KeyEvent e) {
        if (tecla == KeyEvent.KEYCODE_VOLUME_DOWN || tecla == KeyEvent.KEYCODE_VOLUME_UP) {
            for (String id : avisos.keySet()) Acoes.calar(this, id);
            return true;
        }
        return super.onKeyDown(tecla, e);
    }

    // Com o celular no bolso, a tela acesa não pode concluir uma tarefa sem querer: aí só vale o segundo toque.
    @Override
    public void onSensorChanged(SensorEvent e) {
        noBolso = e.values[0] < Math.min(5f, e.sensor.getMaximumRange());
    }

    @Override
    public void onAccuracyChanged(Sensor s, int precisao) {}

    // ---- chamados de fora ----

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

    // ---- desenho ----

    private void desenhar() {
        placas.removeAllViews();
        faltas.clear();
        int i = 0;
        for (Bundle a : avisos.values()) {
            LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
            placas.addView(placa(a, i == 0 ? recuoAlto : 0, i == avisos.size() - 1 ? recuoBaixo : 0), p);
            i++;
        }
    }

    private View placa(final Bundle a, int alto, int baixo) {
        final String id = a.getString("id");
        int fundo = getColor(Notificador.cor(a.getString("importancia")));
        int filete = "media".equals(a.getString("importancia")) ? getColor(R.color.tinta) : 0xffffffff;
        boolean juntas = avisos.size() > 1;

        LinearLayout v = new LinearLayout(this);
        v.setOrientation(LinearLayout.VERTICAL);
        v.setGravity(Gravity.CENTER_VERTICAL);
        v.setBackground(new Fundo(fundo, filete, dp(12), alto, baixo, dp(3), dp(16)));
        v.setPadding(dp(36), alto + dp(36), dp(36), baixo + dp(32));

        String tipo = a.getString("tipo");
        if (Aviso.COBRAR.equals(tipo) || Aviso.PRAZO.equals(tipo)) {
            v.addView(texto(Aviso.COBRAR.equals(tipo) ? "Cobrar de novo" : "Prazo", 24, 700, filete));
        }
        TextView hora = texto(a.getString("hora"), juntas ? 64 : 104, 800, filete);
        hora.setLetterSpacing(-0.03f);
        hora.setIncludeFontPadding(false);
        v.addView(hora);
        TextView titulo = texto(a.getString("titulo"), juntas ? 26 : 34, 700, filete);
        titulo.setMaxLines(juntas ? 3 : 6);
        titulo.setEllipsize(TextUtils.TruncateAt.END);
        v.addView(titulo, comMargem(dp(4)));
        TextView falta = texto(textoFalta(a), 20, 400, filete);
        faltas.put(id, falta);
        v.addView(falta, comMargem(dp(8)));

        Button concluir = botao("Concluir", filete, fundo, filete);
        concluir.setOnClickListener(new Toque() {
            @Override void tocar() { Acoes.concluir(AlarmeActivity.this, id, a.getString("dia")); }
        });
        Button adiar = botao("Adiar 10 min", 0, filete, filete);
        adiar.setOnClickListener(new Toque() {
            @Override void tocar() {
                Acoes.adiar(AlarmeActivity.this, a);
                avisos.remove(id);
                redesenharOuFechar();
            }
        });
        Button fechar = botao("Fechar", 0, filete, 0);
        fechar.setOnClickListener(new Toque() {
            @Override void tocar() {
                Acoes.calar(AlarmeActivity.this, id);
                avisos.remove(id);
                redesenharOuFechar();
            }
        });

        LinearLayout botoes = new LinearLayout(this);
        LinearLayout.LayoutParams metade = new LinearLayout.LayoutParams(0, dp(60), 1f);
        LinearLayout.LayoutParams outraMetade = new LinearLayout.LayoutParams(0, dp(60), 1f);
        outraMetade.leftMargin = dp(12);
        botoes.addView(concluir, metade);
        botoes.addView(adiar, outraMetade);
        v.addView(botoes, comMargem(dp(juntas ? 18 : 36)));
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(52));
        p.topMargin = dp(4);
        v.addView(fechar, p);
        return v;
    }

    private abstract class Toque implements View.OnClickListener {
        abstract void tocar();
        @Override public void onClick(View v) {
            long agora = SystemClock.elapsedRealtime();
            boolean segundo = agora - tocouNoBolso < 5_000L;
            tocouNoBolso = agora;
            if (!noBolso || segundo) tocar();
        }
    }

    private static String textoFalta(Bundle a) {
        long falta = Math.round((a.getLong("evento") - System.currentTimeMillis()) / 60000.0);
        return falta > 1 ? "Faltam " + falta + " minutos" : falta == 1 ? "Falta 1 minuto" : falta == 0 ? "É agora" : "Já passou do horário";
    }

    private TextView texto(String s, int tamanho, int peso, int cor) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextSize(TypedValue.COMPLEX_UNIT_SP, tamanho);
        t.setTextColor(cor);
        vestir(t, peso);
        return t;
    }

    private void vestir(TextView t, int peso) {
        t.setTypeface(fonte);
        t.setFontVariationSettings("'wght' " + peso);
    }

    private Button botao(String s, int fundo, int corTexto, int borda) {
        Button b = new Button(this);
        b.setText(s);
        b.setAllCaps(false);
        b.setTextSize(TypedValue.COMPLEX_UNIT_SP, 19);
        b.setTextColor(corTexto);
        vestir(b, 700);
        b.setPadding(dp(6), dp(3), dp(6), 0);
        b.setStateListAnimator(null);
        GradientDrawable forma = new GradientDrawable();
        forma.setColor(fundo);
        forma.setCornerRadius(dp(6));
        if (borda != 0) forma.setStroke(dp(2), borda);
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

    /** O fundo da placa: cor cheia com o filete por dentro, como nas placas de estrada. */
    private static final class Fundo extends Drawable {
        private final Paint tinta = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final RectF area = new RectF();
        private final int fundo;
        private final int filete;
        private final int margem;
        private final int alto;
        private final int baixo;
        private final int grossura;
        private final int curva;

        Fundo(int fundo, int filete, int margem, int alto, int baixo, int grossura, int curva) {
            this.fundo = fundo;
            this.filete = filete;
            this.margem = margem;
            this.alto = alto;
            this.baixo = baixo;
            this.grossura = grossura;
            this.curva = curva;
        }

        @Override public void draw(Canvas tela) {
            tinta.setStyle(Paint.Style.FILL);
            tinta.setColor(fundo);
            tela.drawRect(getBounds(), tinta);
            tinta.setStyle(Paint.Style.STROKE);
            tinta.setStrokeWidth(grossura);
            tinta.setColor(filete);
            area.set(getBounds());
            area.left += margem;
            area.right -= margem;
            area.top += alto + margem;
            area.bottom -= baixo + margem;
            tela.drawRoundRect(area, curva, curva, tinta);
        }

        @Override public void setAlpha(int a) {}
        @Override public void setColorFilter(ColorFilter f) {}
        @Override public int getOpacity() { return PixelFormat.OPAQUE; }
    }
}
