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
    private static final int[] ANTECEDENCIAS = {15, 5, 0};
    private static final int[] NA_HORA = {0};
    private static final LocalTime MANHA = LocalTime.of(8, 0); // quando avisar do que só tem o dia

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

    /** Sábado, domingo e feriado não contam para o que é da Sirtec; o que é pessoal continua valendo. */
    static boolean pula(Tarefa t, LocalDate dia) {
        return !t.pessoal && !diaUtil(dia);
    }

    static boolean diaUtil(LocalDate dia) {
        return dia.getDayOfWeek().getValue() < 6 && !Feriados.eh(dia);
    }

    private static boolean ehFeriado(Tarefa t, LocalDate dia) {
        return !t.pessoal && Feriados.eh(dia);
    }

    /** O próprio dia ou o primeiro depois dele que conta. */
    static LocalDate proximoValido(Tarefa t, LocalDate dia) {
        while (pula(t, dia)) dia = dia.plusDays(1);
        return dia;
    }

    /** O dia que a pessoa escolheu: vale até no fim de semana. Só o feriado passa para o próximo dia que conta. */
    static LocalDate diaValido(Tarefa t, LocalDate dia) {
        return ehFeriado(t, dia) ? proximoValido(t, dia) : dia;
    }

    static boolean ocorre(Tarefa t, LocalDate dia) {
        if (t.reuniao && !t.recorrente) return dia.equals(t.data);
        if (!t.recorrente || dia.isBefore(t.data)) return false;
        if ("mensal".equals(t.frequencia)) return ocorreNoMes(t, dia, dia) || ocorreNoMes(t, dia, dia.withDayOfMonth(1).minusDays(1));
        if ("diaria".equals(t.frequencia)) return !pula(t, dia);
        return "semanal".equals(t.frequencia) && t.dias[dia.getDayOfWeek().getValue() % 7] && !ehFeriado(t, dia); // domingo = 0; sábado marcado na lista vale
    }

    /** Todo mês: se cair em dia que não conta, a tarefa passa para o próximo; a reunião não acontece. */
    private static boolean ocorreNoMes(Tarefa t, LocalDate dia, LocalDate mes) {
        LocalDate marcado = mes.withDayOfMonth(Math.min(t.diaMes, mes.lengthOfMonth()));
        if (marcado.isBefore(t.data) || t.reuniao && pula(t, marcado)) return false;
        return dia.equals(proximoValido(t, marcado));
    }

    /** A pontual que falta fazer aparece neste dia? No dia marcado e, depois dele, nos dias que contam. */
    static boolean pontualEm(Tarefa t, LocalDate dia) {
        LocalDate marcada = diaValido(t, t.data);
        return dia.equals(marcada) || dia.isAfter(marcada) && !pula(t, dia);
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
                for (LocalDate d = primeiro; !d.isAfter(ultimo); d = d.plusDays(1)) {
                    if (pontualEm(t, d)) incluir(saida, t, d, t.hora, tipo, ANTECEDENCIAS, de, ate, zona);
                }
            }
            boolean mesmoHorario = t.prazoHora != null && t.prazoHora.equals(t.hora)
                    && t.prazoData != null && !t.prazoData.isBefore(t.data);
            if (t.prazoData != null && t.prazoHora != null && !mesmoHorario) {
                incluir(saida, t, diaValido(t, t.prazoData), t.prazoHora, Aviso.PRAZO, ANTECEDENCIAS, de, ate, zona);
            }
            if (t.hora == null) { // só o dia: avisa uma vez, de manhã. Nos dias seguintes ela fica no resumo da manhã.
                LocalDate diaDoPrazo = diaDoPrazo(t);
                LocalDate doDia = manhaDaTarefa(t, zona);
                if (diaDoPrazo != null) incluir(saida, t, diaDoPrazo, MANHA, t.cobrada ? Aviso.COBRAR_NO_DIA : Aviso.PRAZO_DO_DIA, NA_HORA, de, ate, zona);
                if (!doDia.equals(diaDoPrazo)) incluir(saida, t, doDia, MANHA, Aviso.NO_DIA, NA_HORA, de, ate, zona);
            }
        } else {
            String tipo = t.reuniao ? Aviso.REUNIAO : t.hora == null ? Aviso.NO_DIA : Aviso.TAREFA;
            for (LocalDate d = primeiro; !d.isAfter(ultimo); d = d.plusDays(1)) {
                if (ocorre(t, d) && !feitas.contains(idFeita(t.id, d))) incluir(saida, t, d, t.hora == null ? MANHA : t.hora, tipo, t.hora == null ? NA_HORA : ANTECEDENCIAS, de, ate, zona);
            }
        }
    }

    /** Tarefa sem horário: a primeira manhã, do dia dela em diante, que ainda não tinha passado quando ela foi anotada. */
    private static LocalDate manhaDaTarefa(Tarefa t, ZoneId zona) {
        LocalDate anotada = dataDe(t.em, zona);
        LocalDate dia = anotada.isAfter(t.data) ? proximoValido(t, anotada) : diaValido(t, t.data);
        return instante(dia, MANHA, zona) > t.em ? dia : proximoValido(t, dia.plusDays(1));
    }

    /** O dia do prazo que não tem horário, ou null. */
    private static LocalDate diaDoPrazo(Tarefa t) {
        return t.prazoData == null || t.prazoHora != null ? null : diaValido(t, t.prazoData);
    }

    private static void incluir(List<Aviso> saida, Tarefa t, LocalDate dia, LocalTime hora, String tipo, int[] antecedencias, long de, long ate, ZoneId zona) {
        long evento = instante(dia, hora, zona);
        boolean prazoHoje = t.hora != null && dia.equals(diaDoPrazo(t));
        for (int minutos : antecedencias) {
            long quando = evento - minutos * MINUTO;
            // Aviso de antes da última mudança na tarefa não vale: ela foi criada ou alterada depois dele.
            if (quando > de && quando <= ate && quando > t.em) saida.add(new Aviso(t, dia, hora, tipo, prazoHoje, quando, evento));
        }
    }
}
