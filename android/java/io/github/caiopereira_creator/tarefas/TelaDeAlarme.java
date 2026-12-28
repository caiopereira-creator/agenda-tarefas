package io.github.caiopereira_creator.tarefas;

import android.app.Activity;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.view.KeyEvent;
import android.view.WindowManager;

/**
 * O que as telas por cima do bloqueio têm em comum: acendem o celular, calam com os botões de volume e de início,
 * fecham sozinhas depois de um tempo e não aceitam toque sem querer.
 */
abstract class TelaDeAlarme extends Activity implements SensorEventListener {
    private static final long SUSTO = 800L;

    final Handler relogio = new Handler(Looper.getMainLooper());
    boolean visivel;
    long apareceu;
    private final Runnable apagar = new Runnable() {
        @Override public void run() { acabouOTempo(); }
    };
    private SensorManager sensores;
    private boolean noBolso;
    private long tocouNoBolso = -5_000L;

    /** Já viu: para o som e deixa a notificação. */
    abstract void calar();

    /** Ninguém mexeu: a tela se apaga e a notificação continua no bloqueio. */
    abstract void acabouOTempo();

    /** Quanto tempo a tela fica acesa sem ninguém mexer. */
    abstract long tempoAcesa();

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
        sensores = getSystemService(SensorManager.class);
    }

    @Override
    public void onWindowFocusChanged(boolean temFoco) {
        super.onWindowFocusChanged(temFoco);
        if (temFoco) apareceu = SystemClock.elapsedRealtime();
    }

    @Override
    protected void onResume() {
        super.onResume();
        visivel = true;
        Sensor s = sensores.getDefaultSensor(Sensor.TYPE_PROXIMITY);
        if (s != null) sensores.registerListener(this, s, SensorManager.SENSOR_DELAY_NORMAL);
    }

    @Override
    protected void onPause() {
        super.onPause();
        visivel = false;
        sensores.unregisterListener(this);
        noBolso = false;
    }

    @Override
    protected void onDestroy() {
        super.onDestroy();
        relogio.removeCallbacksAndMessages(null);
    }

    @Override
    protected void onUserLeaveHint() { // botão início
        calar();
    }

    @Override
    public void onUserInteraction() {
        contarTempo();
    }

    void contarTempo() {
        contarTempo(tempoAcesa());
    }

    void contarTempo(long tempo) {
        relogio.removeCallbacks(apagar);
        relogio.postDelayed(apagar, tempo);
    }

    /** Como em todo despertador, o botão de volume para o som. É visto antes de qualquer parte da tela, que poderia ficar com ele. */
    @Override
    public boolean dispatchKeyEvent(KeyEvent e) {
        if (e.getKeyCode() != KeyEvent.KEYCODE_VOLUME_DOWN && e.getKeyCode() != KeyEvent.KEYCODE_VOLUME_UP) return super.dispatchKeyEvent(e);
        if (e.getAction() == KeyEvent.ACTION_DOWN && e.getRepeatCount() == 0) {
            onUserInteraction();
            calar();
        }
        return true;
    }

    /**
     * A tela não pode concluir uma tarefa sem querer: no bolso só vale o segundo toque e, com o celular em uso,
     * o que a pessoa já ia tocar quando ela apareceu não conta.
     */
    boolean valeOToque() {
        long agora = SystemClock.elapsedRealtime();
        if (agora - apareceu < SUSTO) return false;
        boolean segundo = agora - tocouNoBolso < 5_000L;
        tocouNoBolso = agora;
        return !noBolso || segundo;
    }

    @Override
    public void onSensorChanged(SensorEvent e) {
        noBolso = e.values[0] < Math.min(5f, e.sensor.getMaximumRange());
    }

    @Override
    public void onAccuracyChanged(Sensor s, int precisao) {}
}
