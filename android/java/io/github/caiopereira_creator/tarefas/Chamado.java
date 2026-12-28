package io.github.caiopereira_creator.tarefas;

import android.app.Activity;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.ServiceConnection;
import android.os.Bundle;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.Message;
import android.os.Messenger;
import android.os.Parcel;
import android.os.RemoteException;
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
    private static final long INTERVALO = Planejador.MINUTO; // entre um pedido sem resposta e o próximo
    private static final long LIMITE = 8_000L; // o Android dá 10 segundos para quem é chamado

    static void pedirEndereco(final Context contexto) {
        final Context c = contexto.getApplicationContext();
        final String id;
        final String chave;
        synchronized (Armazem.TRAVA) {
            JSONObject e = Armazem.abrir(c);
            chave = e.optString("avisoChave");
            long agora = System.currentTimeMillis();
            if (chave.isEmpty() || Armazem.texto(e, "token") == null) return;
            if (agora - e.optLong("avisoEm") < VALE || Math.abs(agora - e.optLong("avisoPedido")) < INTERVALO) return;
            id = e.optString("avisoId", UUID.randomUUID().toString());
            try {
                e.put("avisoId", id).put("avisoPedido", agora).put("avisoErro", "sem resposta");
            } catch (JSONException erro) {
                throw new IllegalStateException(erro);
            }
            Armazem.gravar(c);
        }
        final Bundle pedido = new Bundle();
        pedido.putString("scope", "GCM");
        pedido.putString("sender", chave);
        pedido.putString("subscription", chave);
        pedido.putString("X-subscription", chave);
        pedido.putString("subtype", "wp:" + id);
        pedido.putString("X-subtype", "wp:" + id);
        new Handler(Looper.getMainLooper()).post(new Runnable() {
            @Override public void run() { new Conversa(c, pedido, id).comecar(); }
        });
    }

    /** Pergunta direto ao serviço do Google Play, como os apps de hoje; se ele não atender, pelo jeito antigo, com um aviso. */
    private static final class Conversa implements ServiceConnection {
        private static final long PACIENCIA = 20_000L;
        private static final String JEITO_ANTIGO = "com.google.android.gms.iid.IMessengerCompat";
        private final Context c;
        private final Bundle pedido;
        private final String id;
        private boolean acabou;
        private final Handler fila = new Handler(Looper.getMainLooper()) {
            @Override public void handleMessage(Message m) {
                Bundle resposta = m.getData().getBundle("data");
                if (!acabar()) return;
                if (resposta == null) resposta = Bundle.EMPTY;
                if (guardar(c, id, resposta.getString("registration_id"), resposta.getString("error"))) {
                    Log.i("Tarefas", "Endereço de avisos recebido na conversa com o Google Play");
                    Sincronizador.emSegundoPlano(c);
                } else {
                    pedirPorAviso();
                }
            }
        };
        private final Runnable cansar = new Runnable() {
            @Override public void run() { if (acabar()) pedirPorAviso(); }
        };

        Conversa(Context c, Bundle pedido, String id) {
            this.c = c;
            this.pedido = pedido;
            this.id = id;
        }

        void comecar() {
            fila.postDelayed(cansar, PACIENCIA);
            try {
                if (c.bindService(new Intent("com.google.android.c2dm.intent.REGISTER").setPackage(GOOGLE), this, Context.BIND_AUTO_CREATE)) return;
            } catch (SecurityException erro) {
                Log.w("Tarefas", "O Google Play não atendeu", erro);
            }
            cansar.run();
        }

        @Override
        public void onServiceConnected(ComponentName nome, IBinder google) {
            Bundle dados = new Bundle();
            dados.putBoolean("oneWay", false);
            dados.putString("pkg", c.getPackageName());
            dados.putBundle("data", pedido);
            Message m = Message.obtain();
            m.what = 1; // pedido de registro
            m.arg1 = 1;
            m.replyTo = new Messenger(fila);
            m.setData(dados);
            try {
                if (JEITO_ANTIGO.equals(google.getInterfaceDescriptor())) {
                    Parcel p = Parcel.obtain();
                    p.writeInterfaceToken(JEITO_ANTIGO);
                    p.writeInt(1);
                    m.writeToParcel(p, 0);
                    google.transact(IBinder.FIRST_CALL_TRANSACTION, p, null, IBinder.FLAG_ONEWAY);
                    p.recycle();
                } else {
                    new Messenger(google).send(m);
                }
            } catch (RemoteException erro) {
                Log.w("Tarefas", "O Google Play não recebeu o pedido", erro);
                cansar.run();
            }
        }

        @Override
        public void onServiceDisconnected(ComponentName nome) {
            cansar.run();
        }

        private boolean acabar() {
            if (acabou) return false;
            acabou = true;
            fila.removeCallbacks(cansar);
            try {
                c.unbindService(this);
            } catch (IllegalArgumentException erro) { // nem chegou a ligar
                Log.w("Tarefas", "Sem conversa com o Google Play para encerrar");
            }
            return true;
        }

        private void pedirPorAviso() {
            c.sendBroadcast(new Intent("com.google.iid.TOKEN_REQUEST").setPackage(GOOGLE).putExtras(pedido)
                    .putExtra("app", PendingIntent.getBroadcast(c, 0, new Intent(), PendingIntent.FLAG_IMMUTABLE)) // diz quem está pedindo
                    .putExtra("kid", "0:" + id));
        }
    }

    @Override
    public void onReceive(Context contexto, Intent i) {
        final Context c = contexto.getApplicationContext();
        if (CHEGOU_ENDERECO.equals(i.getAction())) { // a resposta de pedirPorAviso
            String resposta = i.getStringExtra("registration_id");
            String[] partes = resposta == null ? new String[0] : resposta.split(":", 3); // na frente vem o "kid" do pedido: "0:id:endereço"
            boolean comPedido = partes.length == 3 && "0".equals(partes[0]);
            if (!guardar(c, comPedido ? partes[1] : null, comPedido ? partes[2] : resposta, i.getStringExtra("error"))) return;
        }
        else Log.i("Tarefas", "O computador chamou");
        if (isOrderedBroadcast()) setResultCode(Activity.RESULT_OK); // o Google espera saber que chegou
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
                Sincronizador.executarOuInsistir(c);
                if (pronto.compareAndSet(false, true)) espera.finish();
            }
        });
    }

    /** O banco avisou que o endereço não existe mais: da próxima vez, pede outro. */
    static void esquecerEndereco(JSONObject e) {
        for (String campo : new String[]{"aviso", "avisoEntregue", "avisoId", "avisoEm", "avisoPedido"}) e.remove(campo);
    }

    /** "ok" ou o motivo de o computador ainda não conseguir chamar este celular. */
    static String situacao(JSONObject e) {
        return e.optBoolean("avisoEntregue") ? "ok" : e.has("aviso") ? "falta entregar" : e.optString("avisoErro", "sem pedido");
    }

    /** Devolve false se o Google recusou ou se a resposta é de um pedido antigo. */
    private static boolean guardar(Context c, String id, String endereco, String erro) {
        synchronized (Armazem.TRAVA) {
            try {
                JSONObject e = Armazem.abrir(c);
                if (id != null && !id.equals(e.optString("avisoId"))) return false;
                if (endereco == null) {
                    Log.w("Tarefas", "O Google não deu o endereço de avisos: " + erro);
                    e.put("avisoErro", String.valueOf(erro));
                } else {
                    e.put("aviso", "https://fcm.googleapis.com/fcm/send/" + endereco).put("avisoEm", System.currentTimeMillis());
                    e.remove("avisoEntregue");
                }
                Armazem.gravar(c);
            } catch (JSONException x) {
                throw new IllegalStateException(x);
            }
        }
        return endereco != null;
    }
}
