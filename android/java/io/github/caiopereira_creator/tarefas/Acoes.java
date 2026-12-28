package io.github.caiopereira_creator.tarefas;

import android.content.Context;
import android.os.Bundle;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import java.util.Set;

/** O que os botões da notificação e da tela de alarme fazem, sem abrir o app. */
final class Acoes {
    private Acoes() {}

    static void concluir(Context c, String id, String dia) {
        synchronized (Armazem.TRAVA) {
            try {
                JSONObject e = Armazem.abrir(c);
                Armazem.usou(e);
                Tarefa t = Armazem.tarefa(e, id);
                if (t != null && t.porDia()) {
                    Armazem.mudar(e, id + "|" + dia, new JSONObject().put("k", "feita").put("tarefa", id).put("dia", dia).put("feita", true));
                } else if (t != null && !t.concluida) {
                    JSONObject dados = new JSONObject(e.getJSONObject("registros").getJSONObject(id).getJSONObject("dados").toString());
                    Armazem.mudar(e, id, dados.put("concluidaEm", System.currentTimeMillis()));
                }
                e.getJSONObject("sonecas").remove(id);
                e.getJSONObject("tocando").remove(id);
                Armazem.gravar(c);
            } catch (JSONException erro) {
                Log.e("Tarefas", "Não consegui concluir", erro);
            }
        }
        Notificador.cancelar(c, id);
        Agendador.ajustarSom(c);
        Agendador.processar(c);
        SincroniaJob.agora(c);
        AlarmeActivity.tirar(id);
        Telas.avisar();
    }

    static void adiar(Context c, Bundle aviso) {
        String id = aviso.getString("id");
        long agora = System.currentTimeMillis();
        synchronized (Armazem.TRAVA) {
            try {
                JSONObject e = Armazem.abrir(c);
                Armazem.usou(e);
                if (Tarefa.TESTE.equals(id)) e.put("teste", agora + Agendador.SONECA);
                else e.getJSONObject("sonecas").put(id, new JSONObject()
                        .put("quando", agora + Agendador.SONECA).put("criada", agora)
                        .put("dia", aviso.getString("dia")).put("hora", aviso.getString("hora"))
                        .put("tipo", aviso.getString("tipo")).put("prazoHoje", aviso.getBoolean("prazoHoje")).put("evento", aviso.getLong("evento")));
                e.getJSONObject("tocando").remove(id);
                Armazem.gravar(c);
            } catch (JSONException erro) {
                Log.e("Tarefas", "Não consegui adiar", erro);
            }
        }
        Notificador.cancelar(c, id);
        Agendador.ajustarSom(c);
        Agendador.processar(c);
    }

    /** Arrastou o aviso da parada: o que ficou sem resposta sai dos dois aparelhos e volta na próxima. */
    static void fecharParada(Context c) {
        synchronized (Armazem.TRAVA) {
            try {
                JSONObject e = Armazem.abrir(c);
                Parada p = Parada.ler(e);
                if (p != null && !p.volta) {
                    Set<String> vistas = Armazem.vistas(e, p);
                    for (Tarefa t : Armazem.falta(e, p)) vistas.add(t.id);
                    Armazem.mudar(e, Parada.AVISO, new JSONObject().put("k", Parada.AVISO).put("dia", p.dia.toString()).put("hora", p.hora.toString()).put("vistas", new JSONArray(vistas)));
                    Armazem.gravar(c);
                }
            } catch (JSONException erro) {
                Log.e("Tarefas", "Não consegui fechar a parada", erro);
            }
        }
        esquecerToque(c, Parada.AVISO);
        SincroniaJob.agora(c);
        Telas.avisar();
    }

    /** Só para o som; a tarefa continua na tela de bloqueio. */
    static void calar(Context c, String id) {
        esquecerToque(c, id);
        Notificador.silenciar(c, id);
    }

    static void esquecerToque(Context c, String id) {
        synchronized (Armazem.TRAVA) {
            JSONObject e = Armazem.abrir(c);
            if (e.optJSONObject("tocando").remove(id) != null) Armazem.gravar(c);
        }
        Agendador.ajustarSom(c);
    }

    /** Abriu o app ou tocou em parar o som: já viu o aviso. */
    static void calarTudo(Context c) {
        List<String> ids = new ArrayList<>();
        synchronized (Armazem.TRAVA) {
            for (Iterator<String> i = Armazem.abrir(c).optJSONObject("tocando").keys(); i.hasNext(); ) ids.add(i.next());
        }
        for (String id : ids) calar(c, id);
    }
}
