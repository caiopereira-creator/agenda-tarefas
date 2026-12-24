package io.github.caiopereira_creator.tarefas;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;
import java.util.Set;

/**
 * Decide quando avisar. São as mesmas regras de web/regras.js, repetidas aqui porque o alarme
 * precisa funcionar com o app fechado; testes/comparar.sh confere se os dois concordam.
 */
final class Planejador {
    static final long MINUTO = 60_000L;
    static final long DIA = 86_400_000L;
    private static final int[] ANTECEDENCIAS = {15, 5};

    private Planejador() {}

    static String idFeita(String idTarefa, LocalDate dia) {
        return idTarefa + "|" + dia;
    }

    static LocalDate dataDe(long ms, ZoneId zona) {
        return Instant.ofEpochMilli(ms).atZone(zona).toLocalDate();
    }

    static long instante(LocalDate dia, LocalTime hora, ZoneId zona) {
        return dia.atTime(hora).atZone(zona).toInstant().toEpochMilli();
    }

    static boolean ocorre(Tarefa t, LocalDate dia) {
        if (t.reuniao && !t.recorrente) return dia.equals(t.data);
        if (!t.recorrente || dia.isBefore(t.data)) return false;
        switch (t.frequencia) {
            case "diaria": return true;
            case "semanal": return t.dias[dia.getDayOfWeek().getValue() % 7]; // domingo = 0
            case "mensal": return dia.getDayOfMonth() == Math.min(t.diaMes, dia.lengthOfMonth());
            default: return false;
        }
    }

    /** A ocorrência deste dia ainda está para fazer? */
    static boolean pendente(Tarefa t, LocalDate dia, Set<String> feitas) {
        return t.porDia() ? !feitas.contains(idFeita(t.id, dia)) : !t.concluida;
    }

    /** Avisos com instante depois de "de" e até "ate", em ordem. */
    static List<Aviso> avisosEntre(Collection<Tarefa> tarefas, Set<String> feitas, long de, long ate, ZoneId zona) {
        List<Aviso> saida = new ArrayList<>();
        for (Tarefa t : tarefas) avisosDaTarefa(saida, t, feitas, de, ate, zona);
        Collections.sort(saida, new Comparator<Aviso>() {
            @Override public int compare(Aviso a, Aviso b) {
                int c = Long.compare(a.instante, b.instante);
                return c != 0 ? c : a.tarefa.id.compareTo(b.tarefa.id);
            }
        });
        return saida;
    }

    static Aviso proximoAviso(Tarefa t, Set<String> feitas, long depois, ZoneId zona) {
        List<Aviso> avisos = avisosEntre(Collections.singletonList(t), feitas, depois, depois + 45 * DIA, zona);
        return avisos.isEmpty() ? null : avisos.get(0);
    }

    private static void avisosDaTarefa(List<Aviso> saida, Tarefa t, Set<String> feitas, long de, long ate, ZoneId zona) {
        LocalDate inicio = dataDe(de, zona);
        LocalDate primeiro = inicio.isAfter(t.data) ? inicio : t.data;
        LocalDate ultimo = dataDe(ate + ANTECEDENCIAS[0] * MINUTO, zona);
        if (!t.porDia()) {
            if (t.concluida) return;
            if (t.hora != null) {
                // Pontual não concluída passa para o dia seguinte no mesmo horário, então avisa todo dia até concluir.
                String tipo = t.cobrada ? Aviso.COBRAR : Aviso.TAREFA;
                for (LocalDate d = primeiro; !d.isAfter(ultimo); d = d.plusDays(1)) incluir(saida, t, d, t.hora, tipo, de, ate, zona);
            }
            boolean mesmoHorario = t.prazoHora != null && t.prazoHora.equals(t.hora)
                    && t.prazoData != null && !t.prazoData.isBefore(t.data);
            if (t.prazoData != null && t.prazoHora != null && !mesmoHorario) {
                incluir(saida, t, t.prazoData, t.prazoHora, Aviso.PRAZO, de, ate, zona);
            }
        } else if (t.hora != null) {
            String tipo = t.reuniao ? Aviso.REUNIAO : Aviso.TAREFA;
            for (LocalDate d = primeiro; !d.isAfter(ultimo); d = d.plusDays(1)) {
                if (ocorre(t, d) && !feitas.contains(idFeita(t.id, d))) incluir(saida, t, d, t.hora, tipo, de, ate, zona);
            }
        }
    }

    private static void incluir(List<Aviso> saida, Tarefa t, LocalDate dia, LocalTime hora, String tipo, long de, long ate, ZoneId zona) {
        long evento = instante(dia, hora, zona);
        for (int minutos : ANTECEDENCIAS) {
            long quando = evento - minutos * MINUTO;
            // Aviso de antes da última mudança na tarefa não vale: ela foi criada ou alterada depois dele.
            if (quando > de && quando <= ate && quando > t.em) saida.add(new Aviso(t, dia, hora, tipo, quando, evento));
        }
    }
}
