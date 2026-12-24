package io.github.caiopereira_creator.tarefas;

import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;

import org.json.JSONException;
import org.json.JSONObject;

import java.util.UUID;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Faz o que foi anotado no computador chegar em segundos, com o app fechado. O celular pede um endereço ao
 * Google Play e entrega ao banco; quando algo muda, a função tarefas-avisar manda um aviso vazio para ele, que só
 * quer dizer "busque agora". É o mesmo caminho das notificações dos sites, por isso não precisa de biblioteca.
 */
public final class Chamado extends BroadcastReceiver {
    private static final String GOOGLE = "com.google.android.gms";
    private static final String CHEGOU_ENDERECO = "com.google.android.c2dm.intent.REGISTRATION";
    private static final long VALE = 3 * Planejador.DIA; // depois disso confere se o endereço ainda é o mesmo
    private static final long LIMITE = 8_000L; // o Android dá 10 segundos para quem é chamado

    static void pedirEndereco(Context c) {
        String id;
        String chave;
        synchronized (Armazem.TRAVA) {
            JSONObject e = Armazem.abrir(c);
            chave = e.optString("avisoChave");
            if (chave.isEmpty() || Armazem.texto(e, "token") == null || System.currentTimeMillis() - e.optLong("avisoEm") < VALE) return;
            id = e.optString("avisoId");
            if (id.isEmpty()) {
                id = UUID.randomUUID().toString();
                try {
                    e.put("avisoId", id);
                } catch (JSONException erro) {
                    throw new IllegalStateException(erro);
                }
                Armazem.gravar(c);
            }
        }
        c.sendBroadcast(new Intent("com.google.iid.TOKEN_REQUEST").setPackage(GOOGLE)
                .putExtra("app", PendingIntent.getBroadcast(c, 0, new Intent(), PendingIntent.FLAG_IMMUTABLE)) // diz quem está pedindo
                .putExtra("scope", "GCM")
                .putExtra("sender", chave).putExtra("subscription", chave).putExtra("X-subscription", chave)
                .putExtra("subtype", "wp:" + id).putExtra("X-subtype", "wp:" + id)
                .putExtra("kid", "0:" + id));
    }

    @Override
    public void onReceive(Context contexto, Intent i) {
        final Context c = contexto.getApplicationContext();
        if (CHEGOU_ENDERECO.equals(i.getAction())) guardar(c, i);
        final PendingResult espera = goAsync();
        final AtomicBoolean pronto = new AtomicBoolean();
        new Handler(Looper.getMainLooper()).postDelayed(new Runnable() {
            @Override public void run() {
                if (!pronto.compareAndSet(false, true)) return;
                SincroniaJob.agora(c); // internet lenta: o Android continua por outro caminho
                espera.finish();
            }
        }, LIMITE);
        Sincronizador.FILA.execute(new Runnable() {
            @Override public void run() {
                Sincronizador.executar(c);
                if (pronto.compareAndSet(false, true)) espera.finish();
            }
        });
    }

    private static void guardar(Context c, Intent i) {
        String resposta = i.getStringExtra("registration_id");
        if (resposta == null) {
            Log.w("Tarefas", "O Google não deu o endereço de avisos: " + i.getStringExtra("error"));
            return;
        }
        synchronized (Armazem.TRAVA) {
            try {
                JSONObject e = Armazem.abrir(c);
                String antes = "0:" + e.optString("avisoId") + ":"; // vem o "kid" do pedido na frente
                String senha = resposta.startsWith(antes) ? resposta.substring(antes.length()) : resposta;
                e.put("aviso", "https://fcm.googleapis.com/fcm/send/" + senha).put("avisoEm", System.currentTimeMillis());
                e.remove("avisoEntregue");
                Armazem.gravar(c);
            } catch (JSONException erro) {
                Log.e("Tarefas", "guardar o endereço de avisos", erro);
            }
        }
    }
}
