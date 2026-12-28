package io.github.caiopereira_creator.tarefas;

import android.app.Activity;
import android.app.NotificationManager;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.graphics.Color;
import android.provider.Settings;
import android.util.Log;
import android.webkit.JavascriptInterface;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.IOException;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.Iterator;

/** O que as telas (web/dados.js) podem pedir ao Android. */
final class Ponte {
    private final Activity tela;
    private final Telas telas;
    private final Context c;

    Ponte(Activity tela, Telas telas) {
        this.tela = tela;
        this.telas = telas;
        this.c = tela.getApplicationContext();
    }

    /** O que é para responder por cima do bloqueio; null no app. */
    @JavascriptInterface
    public String resposta() {
        return tela instanceof RespostaActivity ? ((RespostaActivity) tela).pedido() : "null";
    }

    @JavascriptInterface
    public void fecharResposta() {
        ((RespostaActivity) tela).respondeu();
    }

    @JavascriptInterface
    public void pintar(String cor) {
        telas.pintar(Color.parseColor(cor));
    }

    @JavascriptInterface
    public void configurar(String url, String chave, String avisoChave) {
        synchronized (Armazem.TRAVA) {
            try {
                Armazem.abrir(c).put("url", url).put("chave", chave).put("avisoChave", avisoChave);
                Armazem.gravar(c);
            } catch (JSONException erro) {
                Log.e("Tarefas", "configurar", erro);
            }
        }
        Chamado.pedirEndereco(c); // na primeira vez que esta versão abre, a chave só chega aqui
    }

    @JavascriptInterface
    public String carregar() {
        synchronized (Armazem.TRAVA) {
            try {
                JSONObject e = Armazem.abrir(c);
                return new JSONObject()
                        .put("registros", e.getJSONObject("registros"))
                        .put("dentro", Armazem.texto(e, "token") != null)
                        .put("usuario", Armazem.texto(e, "usuario"))
                        .put("ultimaSync", e.optLong("ultimaSync"))
                        .put("situacao", Sincronizador.situacao)
                        .put("resumo", e.optString("resumo"))
                        .put("chamado", Chamado.situacao(e))
                        .put("versao", Sincronizador.versao(c))
                        .put("toques", e.has("toques") ? e.getJSONObject("toques") : new JSONObject())
                        .put("temAtalho", PrincipalActivity.temAtalho(c))
                        .put("oferecerAtalho", !PrincipalActivity.temAtalho(c) && !confirmado(e, "atalho"))
                        .put("permissoes", permissoes(c, e))
                        .toString();
            } catch (JSONException erro) {
                throw new IllegalStateException(erro);
            }
        }
    }

    private static JSONObject permissoes(Context c, JSONObject e) throws JSONException {
        return new JSONObject()
                .put("notificacoes", PrincipalActivity.notificacoesLiberadas(c))
                .put("telaCheia", PrincipalActivity.telaCheiaLiberada(c))
                .put("sobrepor", Settings.canDrawOverlays(c))
                .put("xiaomiTela", Xiaomi.abreTela(c) || confirmado(e, "xiaomiTela"))
                .put("xiaomiInicio", Xiaomi.inicioAutomatico(c) || confirmado(e, "xiaomiInicio"))
                .put("bateria", PrincipalActivity.bateriaLiberada(c));
    }

    /** "nada" ou o que a pessoa ainda não liberou para o alarme funcionar. */
    static String falta(Context c, JSONObject e) {
        StringBuilder s = new StringBuilder();
        try {
            JSONObject p = permissoes(c, e);
            for (Iterator<String> i = p.keys(); i.hasNext(); ) {
                String qual = i.next();
                if (!p.getBoolean(qual)) s.append(s.length() == 0 ? "" : ",").append(qual);
            }
        } catch (JSONException erro) {
            throw new IllegalStateException(erro);
        }
        return s.length() == 0 ? "nada" : s.toString();
    }

    @JavascriptInterface
    public void gravar(String mudancas) {
        synchronized (Armazem.TRAVA) {
            try {
                JSONObject e = Armazem.abrir(c);
                JSONArray lista = new JSONArray(mudancas);
                for (int i = 0; i < lista.length(); i++) {
                    JSONObject m = lista.getJSONObject(i);
                    Armazem.mudar(e, m.getString("id"), m.getJSONObject("dados"));
                }
                Armazem.gravar(c);
            } catch (JSONException erro) {
                Log.e("Tarefas", "gravar", erro);
            }
        }
        Agendador.processar(c);
        Notificador.limparResolvidas(c);
        Sincronizador.emSegundoPlano(c);
        SincroniaJob.agora(c); // se estiver sem internet, envia quando ela voltar
    }

    @JavascriptInterface
    public void sincronizar() {
        Sincronizador.emSegundoPlano(c);
    }

    /** Entrar e criar acesso: a resposta volta para window.respostaDoAndroid. */
    @JavascriptInterface
    public void chamar(final int id, final String funcao, final String argumentos) {
        Sincronizador.FILA.execute(new Runnable() {
            @Override public void run() {
                String resposta;
                try {
                    resposta = Sincronizador.chamar(c, funcao, argumentos);
                } catch (Sincronizador.ErroDoBanco erro) {
                    resposta = "!servidor";
                } catch (IOException erro) {
                    resposta = "!sem_internet";
                }
                telas.rodar("respostaDoAndroid(" + id + "," + JSONObject.quote(resposta) + ")");
            }
        });
    }

    @JavascriptInterface
    public void abrirSessao(String token, String usuario) {
        synchronized (Armazem.TRAVA) {
            try {
                JSONObject e = Armazem.abrir(c);
                String antes = Armazem.texto(e, "usuario");
                if (antes != null && !antes.equals(usuario)) e.put("registros", new JSONObject()); // outra conta: não mistura
                // No dia em que entra, o resumo da manhã só começa no dia seguinte se o horário já passou.
                String resumo = e.optString("resumo");
                if (antes == null && !resumo.isEmpty() && !LocalTime.parse(resumo).isAfter(LocalTime.now())) e.put("resumoDia", LocalDate.now().toString());
                e.put("token", token).put("usuario", usuario).put("cursor", 0);
                e.remove("avisoEntregue");
                Armazem.gravar(c);
            } catch (JSONException erro) {
                Log.e("Tarefas", "abrirSessao", erro);
            }
        }
        SincroniaJob.garantir(c);
    }

    @JavascriptInterface
    public void sair() {
        final String token;
        synchronized (Armazem.TRAVA) {
            JSONObject e = Armazem.abrir(c);
            token = Armazem.texto(e, "token");
            for (String campo : new String[]{"token", "usuario", "cursor", "ultimaSync", "resumoDia"}) e.remove(campo);
            try {
                e.put("registros", new JSONObject()).put("sonecas", new JSONObject()).put("tocando", new JSONObject());
            } catch (JSONException erro) {
                Log.e("Tarefas", "sair", erro);
            }
            Armazem.gravar(c);
        }
        SincroniaJob.parar(c);
        c.getSystemService(NotificationManager.class).cancelAll();
        Agendador.processar(c);
        if (token == null) return;
        Sincronizador.FILA.execute(new Runnable() {
            @Override public void run() {
                try {
                    Sincronizador.chamar(c, "tarefas_sair", new JSONObject().put("p_token", token).toString());
                } catch (IOException | JSONException erro) {
                    Log.w("Tarefas", "A sessão antiga continua aberta no banco", erro);
                }
            }
        });
    }

    /** hora "07:00" ou vazio para desligar. */
    @JavascriptInterface
    public void definirResumo(String hora) {
        synchronized (Armazem.TRAVA) {
            try {
                JSONObject e = Armazem.abrir(c).put("resumo", hora);
                boolean aindaVem = !hora.isEmpty() && LocalTime.parse(hora).isAfter(LocalTime.now());
                if (aindaVem) e.remove("resumoDia");
                else e.put("resumoDia", LocalDate.now().toString());
                Armazem.gravar(c);
            } catch (JSONException erro) {
                Log.e("Tarefas", "definirResumo", erro);
            }
        }
        Agendador.processar(c);
    }

    @JavascriptInterface
    public void abrirLink(final String link) {
        tela.runOnUiThread(new Runnable() {
            @Override public void run() { Links.abrir(tela, link); }
        });
    }

    @JavascriptInterface
    public void copiar(final String texto) {
        tela.runOnUiThread(new Runnable() {
            @Override public void run() { c.getSystemService(ClipboardManager.class).setPrimaryClip(ClipData.newPlainText("Link", texto)); }
        });
    }

    @JavascriptInterface
    public String colar() {
        ClipData copiado = c.getSystemService(ClipboardManager.class).getPrimaryClip();
        CharSequence texto = copiado == null || copiado.getItemCount() == 0 ? null : copiado.getItemAt(0).coerceToText(c);
        return texto == null ? "" : texto.toString();
    }

    private static boolean confirmado(JSONObject e, String qual) {
        JSONObject ja = e.optJSONObject("confirmados");
        return ja != null && ja.optBoolean(qual);
    }

    /** "Já liberei", porque nem todo Xiaomi responde se a trava dele está liberada, e "Agora não" do atalho. */
    @JavascriptInterface
    public void confirmar(String qual) {
        synchronized (Armazem.TRAVA) {
            try {
                JSONObject e = Armazem.abrir(c);
                if (!e.has("confirmados")) e.put("confirmados", new JSONObject());
                e.getJSONObject("confirmados").put(qual, true);
                Armazem.gravar(c);
            } catch (JSONException erro) {
                Log.e("Tarefas", "confirmar", erro);
            }
        }
    }

    /** Abre a lista de sons do celular para escolher o toque de reunião ou de tarefa importante. */
    @JavascriptInterface
    public void trocarToque(final String qual) {
        tela.runOnUiThread(new Runnable() {
            @Override public void run() { ((PrincipalActivity) tela).trocarToque(qual); }
        });
    }

    @JavascriptInterface
    public void toquePadrao(String qual) {
        Toques.voltarAoPadrao(c, qual);
    }

    @JavascriptInterface
    public void testar(String toque) {
        Agendador.testar(c, toque, 10_000L);
    }

    @JavascriptInterface
    public void liberar(final String qual) {
        tela.runOnUiThread(new Runnable() {
            @Override public void run() { ((PrincipalActivity) tela).liberar(qual); }
        });
    }

    @JavascriptInterface
    public void criarAtalho() {
        tela.runOnUiThread(new Runnable() {
            @Override public void run() { ((PrincipalActivity) tela).criarAtalho(); }
        });
    }
}
