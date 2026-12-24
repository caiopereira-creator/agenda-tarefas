package io.github.caiopereira_creator.tarefas;

import org.json.JSONArray;
import org.json.JSONObject;

import java.time.LocalDate;
import java.time.LocalTime;

/** Uma tarefa lida do registro guardado. Os campos são os mesmos do webapp (web/regras.js). */
final class Tarefa {
    String id;
    long em;
    String titulo;
    String importancia;
    boolean recorrente;
    LocalDate data;
    LocalTime hora;
    long criadaEm;
    // pontual
    LocalDate prazoData;
    LocalTime prazoHora;
    boolean cobrada;
    boolean concluida;
    // recorrente
    String frequencia;
    final boolean[] dias = new boolean[7];
    int diaMes;

    /** Devolve null se o registro não for de uma tarefa que ainda existe. */
    static Tarefa de(String id, JSONObject dados, long em) {
        if (!"tarefa".equals(dados.optString("k")) || dados.optBoolean("excluida") || dados.isNull("data")) return null;
        Tarefa t = new Tarefa();
        t.id = id;
        t.em = em;
        t.titulo = dados.optString("titulo");
        t.importancia = dados.optString("importancia", "media");
        t.recorrente = "recorrente".equals(dados.optString("tipo"));
        t.data = LocalDate.parse(dados.optString("data"));
        t.hora = hora(dados, "hora");
        t.criadaEm = dados.optLong("criadaEm");
        t.prazoData = dados.isNull("prazoData") ? null : LocalDate.parse(dados.optString("prazoData"));
        t.prazoHora = hora(dados, "prazoHora");
        t.cobrada = dados.optBoolean("cobrada");
        t.concluida = !dados.isNull("concluidaEm") && dados.optLong("concluidaEm") != 0;
        t.frequencia = dados.optString("frequencia");
        JSONArray dias = dados.optJSONArray("diasSemana");
        for (int i = 0; dias != null && i < dias.length(); i++) t.dias[dias.optInt(i) % 7] = true;
        t.diaMes = dados.optInt("diaMes");
        return t;
    }

    private static LocalTime hora(JSONObject dados, String campo) {
        return dados.isNull(campo) ? null : LocalTime.parse(dados.optString(campo));
    }

    boolean alta() {
        return "alta".equals(importancia);
    }

    int peso() {
        return alta() ? 0 : "media".equals(importancia) ? 1 : 2;
    }

    String sinal() {
        return alta() ? "\uD83D\uDD34" : "media".equals(importancia) ? "\uD83D\uDFE1" : "\uD83D\uDFE2"; // 🔴 🟡 🟢
    }
}
