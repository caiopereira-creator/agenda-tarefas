package io.github.caiopereira_creator.tarefas;

import org.json.JSONArray;
import org.json.JSONObject;

import java.time.LocalDate;
import java.time.LocalTime;

/** Uma tarefa ou reunião lida do registro guardado. Os campos são os mesmos do webapp (web/regras.js). */
final class Tarefa {
    static final String TESTE = "teste"; // o alarme de teste, que não é uma tarefa de verdade
    String id;
    long em;
    String titulo;
    String importancia; // só de tarefa: reunião não tem
    boolean pessoal;
    boolean reuniao;
    boolean recorrente;
    LocalDate data;
    LocalTime hora;
    long criadaEm;
    // reunião
    String link;
    String local;
    // tarefa
    String responsavel; // id da pessoa
    LocalDate prazoData;
    LocalTime prazoHora;
    boolean cobrada;
    boolean concluida;
    boolean guardada; // ficou para trás na volta: não toca nem entra na lista até ser trazida de novo
    // o que se repete
    String frequencia;
    final boolean[] dias = new boolean[7];
    int diaMes;

    /** Devolve null se o registro não for de uma tarefa ou reunião que ainda existe. */
    static Tarefa de(String id, JSONObject dados, long em) {
        boolean reuniao = "reuniao".equals(dados.optString("k"));
        if (!reuniao && !"tarefa".equals(dados.optString("k")) || dados.optBoolean("excluida") || dados.isNull("data")) return null;
        Tarefa t = new Tarefa();
        t.reuniao = reuniao;
        t.id = id;
        t.em = em;
        t.titulo = dados.optString("titulo");
        t.importancia = dados.optString("importancia", "media");
        t.pessoal = "pessoal".equals(dados.optString("categoria"));
        t.recorrente = reuniao ? !dados.isNull("frequencia") : "recorrente".equals(dados.optString("tipo"));
        t.data = LocalDate.parse(dados.optString("data"));
        t.hora = hora(dados, "hora");
        t.criadaEm = dados.optLong("criadaEm");
        t.link = texto(dados, "link");
        t.local = texto(dados, "local");
        t.responsavel = texto(dados, "responsavel");
        t.prazoData = dados.isNull("prazoData") ? null : LocalDate.parse(dados.optString("prazoData"));
        t.prazoHora = hora(dados, "prazoHora");
        t.cobrada = dados.optBoolean("cobrada");
        t.concluida = !dados.isNull("concluidaEm") && dados.optLong("concluidaEm") != 0;
        t.guardada = !dados.isNull("guardada") && dados.optLong("guardada") != 0;
        t.frequencia = dados.optString("frequencia");
        JSONArray dias = dados.optJSONArray("diasSemana");
        for (int i = 0; dias != null && i < dias.length(); i++) t.dias[dias.optInt(i) % 7] = true;
        t.diaMes = dados.optInt("diaMes");
        return t;
    }

    static Tarefa deTeste(LocalDate dia, LocalTime hora, boolean reuniao) {
        Tarefa t = new Tarefa();
        t.id = TESTE;
        t.reuniao = reuniao;
        t.titulo = "Teste do alarme";
        t.importancia = "alta";
        t.data = dia;
        t.hora = hora;
        return t;
    }

    private static String texto(JSONObject dados, String campo) {
        return dados.isNull(campo) ? null : dados.optString(campo);
    }

    private static LocalTime hora(JSONObject dados, String campo) {
        return dados.isNull(campo) ? null : LocalTime.parse(dados.optString(campo));
    }

    /** O feito é guardado por dia, e não na própria tarefa. */
    boolean porDia() {
        return reuniao || recorrente;
    }

    boolean alta() {
        return !reuniao && "alta".equals(importancia);
    }

    /** Depende de alguém: tem responsável ou já foi cobrada. O que se repete não tem novo prazo. */
    boolean cobranca() {
        return !porDia() && (responsavel != null || cobrada);
    }

    int peso() {
        return reuniao || alta() ? 0 : "media".equals(importancia) ? 1 : 2;
    }

    String sinal() {
        if (reuniao) return "\uD83D\uDFE3"; // 🟣
        return alta() ? "\uD83D\uDD34" : "media".equals(importancia) ? "\uD83D\uDFE1" : "\uD83D\uDFE2"; // 🔴 🟡 🟢
    }
}
