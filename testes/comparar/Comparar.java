package io.github.caiopereira_creator.tarefas;

import org.json.JSONArray;
import org.json.JSONObject;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.time.LocalDate;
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
            LocalDate uso = caso.isNull("uso") ? null : LocalDate.parse(caso.getString("uso"));
            for (Aviso a : Planejador.avisosEntre(tarefas, feitas, uso, caso.getLong("de"), caso.getLong("ate"), zona)) {
                saida.append(i).append(' ').append(a.tarefa.id).append(' ').append(a.dia).append(' ').append(a.hora).append(' ').append(a.tipo)
                        .append(' ').append(a.instante).append(' ').append(a.evento).append(' ').append(a.texto(a.instante + 61_000L * (i % 20))).append('\n');
            }
            Set<String> vistas = new HashSet<>();
            for (int j = 0; j < caso.getJSONArray("vistas").length(); j++) vistas.add(caso.getJSONArray("vistas").getString(j));
            for (Parada p : Planejador.paradasEntre(tarefas, feitas, uso, caso.getLong("de"), caso.getLong("ate"), zona)) {
                List<String> falta = new ArrayList<>();
                for (Tarefa t : Planejador.faltaNaParada(tarefas, feitas, uso, p.dia, p.ids, vistas, p.dia)) falta.add(t.id);
                saida.append(i).append(p.volta ? " volta " : " parada ").append(p.dia).append(' ').append(p.hora).append(' ').append(p.instante)
                        .append(' ').append(String.join(",", p.ids)).append(" falta ").append(String.join(",", falta)).append('\n');
            }
        }
        System.out.print(saida);
    }
}
