package io.github.caiopereira_creator.tarefas;

import android.app.Notification;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.VibrationAttributes;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;
import android.util.Log;

/**
 * Toca o despertador com o app fechado. O som é do próprio app e sai no volume de alarme: não depende
 * do modo silencioso nem do que cada marca de celular decide para o som das notificações.
 */
public final class SomService extends Service {
    private static final int NUMERO = 2;
    private static final long[] VIBRACAO = {0, 700, 300, 700, 300, 700, 900};
    private static final long[] VIBRACAO_RAPIDA = {0, 250, 150, 250};
    private static final AudioAttributes COMO_ALARME = new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build();
    private static volatile long ate; // até quando tocar
    private static volatile String qual = Toques.IMPORTANTE;
    private static volatile long rapidoAte; // o som curto dos avisos que vão até aqui já saiu
    private static volatile SomService aberto;

    private final Handler relogio = new Handler(Looper.getMainLooper());
    private final Runnable conferir = new Runnable() {
        @Override public void run() {
            relogio.removeCallbacks(this);
            long falta = ate - System.currentTimeMillis();
            if (falta <= 0 || jaSoou(ate, qual)) {
                calar();
                stopForeground(STOP_FOREGROUND_REMOVE);
                stopSelf(pedido);
                return;
            }
            relogio.postDelayed(this, falta);
            if (tocando && !qual.equals(tocandoQual)) calar(); // chegou uma reunião enquanto tocava a tarefa
            if (!tocando) comecar();
        }
    };
    private AudioManager audio;
    private AudioFocusRequest foco;
    private MediaPlayer som;
    private Vibrator vibra;
    private boolean tocando;
    private String tocandoQual;
    private int pedido;
    private int volumeAntes = -1;
    private int volumePosto;

    /** Devolve false se o Android não deixou tocar agora: aí quem toca é a própria notificação. */
    static boolean tocar(Context c, long fim, String toque) {
        ate = fim;
        qual = toque;
        try {
            return c.startForegroundService(new Intent(c, SomService.class)) != null; // null: recusou sem dar erro
        } catch (IllegalStateException | SecurityException erro) {
            Log.w("Tarefas", "O Android não deixou o app tocar agora", erro);
            return false;
        }
    }

    /** Muda até quando toca. Com um horário que já passou, para. */
    static void ajustar(long fim, String toque) {
        ate = fim;
        qual = toque;
        SomService s = aberto;
        if (s != null) s.relogio.post(s.conferir);
    }

    static boolean ligado() {
        return aberto != null;
    }

    /** O som curto toca uma vez só: não repete quando a tela do alarme abre. */
    static boolean jaSoou(long fim, String toque) {
        return Toques.RAPIDO.equals(toque) && fim <= rapidoAte;
    }

    @Override
    public IBinder onBind(Intent i) {
        return null;
    }

    @Override
    public void onCreate() {
        super.onCreate();
        aberto = this;
        audio = getSystemService(AudioManager.class);
    }

    @Override
    public int onStartCommand(Intent i, int flags, int id) {
        pedido = id;
        try {
            Notification n = Notificador.tocando(this);
            if (Build.VERSION.SDK_INT >= 34) startForeground(NUMERO, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SYSTEM_EXEMPTED);
            else startForeground(NUMERO, n);
        } catch (RuntimeException erro) { // toca mesmo assim, pelo tempo que o Android deixar
            Log.e("Tarefas", "O Android não aceitou o som em primeiro plano", erro);
        }
        conferir.run();
        return START_NOT_STICKY;
    }

    @Override
    public void onDestroy() {
        super.onDestroy();
        relogio.removeCallbacksAndMessages(null);
        calar();
        if (aberto == this) aberto = null;
    }

    private void comecar() {
        tocando = true;
        tocandoQual = qual;
        final boolean rapido = Toques.RAPIDO.equals(qual);
        // Numa ligação ou reunião por vídeo, toca baixinho e vibra.
        boolean conversando = audio.getMode() == AudioManager.MODE_IN_CALL || audio.getMode() == AudioManager.MODE_IN_COMMUNICATION;
        if (!conversando) {
            aumentarSeMudo();
            foco = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT).setAudioAttributes(COMO_ALARME).build();
            audio.requestAudioFocus(foco); // pausa a música enquanto toca
        }
        som = escolherSom();
        if (som != null) {
            som.setWakeMode(this, PowerManager.PARTIAL_WAKE_LOCK);
            som.setLooping(!rapido);
            final long deste = ate;
            som.setOnCompletionListener(new MediaPlayer.OnCompletionListener() {
                @Override public void onCompletion(MediaPlayer m) { // só o som curto chega ao fim
                    rapidoAte = deste;
                    calar();
                    conferir.run();
                }
            });
            if (conversando) som.setVolume(0.1f, 0.1f);
            som.start();
        }
        vibra = Build.VERSION.SDK_INT >= 31 ? getSystemService(VibratorManager.class).getDefaultVibrator() : getSystemService(Vibrator.class);
        VibrationEffect efeito = VibrationEffect.createWaveform(rapido ? VIBRACAO_RAPIDA : VIBRACAO, rapido ? -1 : 0);
        if (Build.VERSION.SDK_INT >= 33) vibra.vibrate(efeito, VibrationAttributes.createForUsage(VibrationAttributes.USAGE_ALARM));
        else vibra.vibrate(efeito, COMO_ALARME);
    }

    /** O som escolhido nos Ajustes ou o padrão; se nenhum abrir, o que vem no app. */
    private MediaPlayer escolherSom() {
        MediaPlayer m = null;
        if (Toques.copia(this, qual).exists()) m = abrir(Uri.fromFile(Toques.copia(this, qual)));
        if (m == null) m = abrir(Toques.padrao(this, qual));
        return m != null ? m : abrir(Toques.doApp(this, qual));
    }

    private MediaPlayer abrir(Uri uri) {
        if (uri == null) return null;
        try {
            MediaPlayer m = MediaPlayer.create(this, uri, null, COMO_ALARME, audio.generateAudioSessionId());
            if (m != null) Log.i("Tarefas", "Tocando " + qual + ": " + uri);
            return m;
        } catch (RuntimeException erro) { // antes do primeiro desbloqueio, o som do celular ainda não abre
            Log.w("Tarefas", "Som não abriu: " + uri, erro);
            return null;
        }
    }

    /** Volume de alarme no zero é pior do que não ter alarme: sobe até a metade e devolve no fim. */
    private void aumentarSeMudo() {
        try {
            int maximo = audio.getStreamMaxVolume(AudioManager.STREAM_ALARM);
            int agora = audio.getStreamVolume(AudioManager.STREAM_ALARM);
            if (agora > Math.max(1, maximo / 7)) return;
            volumePosto = (maximo + 1) / 2;
            audio.setStreamVolume(AudioManager.STREAM_ALARM, volumePosto, 0);
            volumeAntes = agora;
        } catch (SecurityException erro) { // Não perturbe total
            Log.w("Tarefas", "O celular não deixou mudar o volume", erro);
        }
    }

    private void calar() {
        if (!tocando) return;
        tocando = false;
        if (som != null) som.release();
        som = null;
        if (!Toques.RAPIDO.equals(tocandoQual)) vibra.cancel(); // a vibração curta pode passar do fim do som
        if (foco != null) audio.abandonAudioFocusRequest(foco);
        foco = null;
        if (volumeAntes >= 0 && audio.getStreamVolume(AudioManager.STREAM_ALARM) == volumePosto) {
            try {
                audio.setStreamVolume(AudioManager.STREAM_ALARM, volumeAntes, 0);
            } catch (SecurityException erro) {
                Log.w("Tarefas", "O celular não deixou devolver o volume", erro);
            }
        }
        volumeAntes = -1;
    }
}
