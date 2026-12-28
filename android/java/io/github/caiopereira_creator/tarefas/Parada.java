package io.github.caiopereira_creator.tarefas;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.List;

/** Uma parada do dia com as tarefas dela ou, para quem ficou dias sem usar, o aviso que chama para escolher. */
final class Parada {
    static final String AVISO = "parada"; // o id dela entre os avisos e o do registro com o que já foi respondido

    final boolean volta;
    final LocalDate dia;
    final LocalTime hora;
    final long instante;
    final List<String> ids = new ArrayList<>();

    Parada(boolean volta, LocalDate dia, LocalTime hora, long instante, List<Tarefa> tarefas) {
        this.volta = volta;
        this.dia = dia;
        this.hora = hora;
        this.instante = instante;
        for (Tarefa t : tarefas) ids.add(t.id);
    }

    JSONObject guardar() throws JSONException {
        return new JSONObject().put("volta", volta).put("dia", dia.toString()).put("hora", hora.toString()).put("instante", instante).put("ids", new JSONArray(ids));
    }

    /** A última que tocou neste celular, ou null. */
    static Parada ler(JSONObject estado) {
        JSONObject o = estado.optJSONObject("parada");
        if (o == null) return null;
        Parada p = new Parada(o.optBoolean("volta"), LocalDate.parse(o.optString("dia")), LocalTime.parse(o.optString("hora")), o.optLong("instante"), new ArrayList<Tarefa>());
        JSONArray lista = o.optJSONArray("ids");
        for (int i = 0; lista != null && i < lista.length(); i++) p.ids.add(lista.optString(i));
        return p;
    }

    String nome() {
        return "Parada das " + hora.getHour() + "h";
    }
}
