package io.github.caiopereira_creator.tarefas;

import org.json.JSONArray;
import org.json.JSONObject;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/** Lê os casos sorteados por comparar.js e imprime o que o Planejador do APK decide para cada um. */
public final class Comparar {
    public static void main(String[] args) throws Exception {
        JSONArray casos = new JSONArray(new String(Files.readAllBytes(Paths.get(args[0])), StandardCharsets.UTF_8));
        ZoneId zona = ZoneId.systemDefault();
        StringBuilder saida = new StringBuilder();
        for (int i = 0; i < casos.length(); i++) {
            JSONObject caso = casos.getJSONObject(i);
            List<Tarefa> tarefas = new ArrayList<>();
            JSONArray lista = caso.getJSONArray("tarefas");
            for (int j = 0; j < lista.length(); j++) {
                JSONObject t = lista.getJSONObject(j);
                Tarefa lida = Tarefa.de(t.getString("id"), t, t.getLong("em"));
                if (lida != null) tarefas.add(lida);
            }
            Set<String> feitas = new HashSet<>();
            JSONArray f = caso.getJSONArray("feitas");
            for (int j = 0; j < f.length(); j++) feitas.add(f.getString(j));
            for (Aviso a : Planejador.avisosEntre(tarefas, feitas, caso.getLong("de"), caso.getLong("ate"), zona)) {
                saida.append(i).append(' ').append(a.tarefa.id).append(' ').append(a.dia).append(' ').append(a.hora).append(' ').append(a.tipo)
                        .append(' ').append(a.instante).append(' ').append(a.evento).append(' ').append(a.texto(a.instante + 61_000L * (i % 20))).append('\n');
            }
        }
        System.out.print(saida);
    }
}
