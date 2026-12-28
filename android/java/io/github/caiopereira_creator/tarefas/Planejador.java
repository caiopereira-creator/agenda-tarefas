package io.github.caiopereira_creator.tarefas;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;
import java.util.Set;

/**
 * Decide quando avisar e o que mostrar em cada parada. São as mesmas regras de web/regras.js, repetidas aqui porque
 * o alarme precisa funcionar com o app fechado; testes/comparar.sh confere se os dois concordam.
 */
final class Planejador {
    static final long MINUTO = 60_000L;
    static final long DIA = 86_400_000L;
    static final LocalTime[] PARADAS = {LocalTime.of(8, 0), LocalTime.of(13, 0), LocalTime.of(17, 0)};
    private static final int[] ANTECEDENCIAS = {15, 5, 0};
    private static final int VAGAS = 5; // tarefas por parada
    private static final int DIAS_SEM_USO = 3; // dias úteis; depois deles, quem volta escolhe o que fica para hoje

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

    // ---- volta sem acúmulo ----

    /** O primeiro dia em que já se passaram 3 dias úteis inteiros sem uso; null se ninguém sabe quando foi o último. */
    static LocalDate ausenteDesde(LocalDate uso) {
        if (uso == null) return null;
        LocalDate dia = uso;
        for (int n = 0; n < DIAS_SEM_USO; ) {
            dia = dia.plusDays(1);
            if (diaUtil(dia)) n++;
        }
        return dia.plusDays(1);
    }

    private static boolean ficouParaTras(Tarefa t, LocalDate dia) {
        return !t.porDia() && !t.concluida && !t.guardada && diaValido(t, t.data).isBefore(dia);
    }

    /** O que ficou dos dias anteriores, por importância e, no empate, a mais antiga. */
    static List<Tarefa> atrasadas(Collection<Tarefa> tarefas, LocalDate dia) {
        List<Tarefa> saida = new ArrayList<>();
        for (Tarefa t : tarefas) if (ficouParaTras(t, dia)) saida.add(t);
        Collections.sort(saida, new Comparator<Tarefa>() {
            @Override public int compare(Tarefa a, Tarefa b) {
                int c = Integer.compare(a.peso(), b.peso());
                if (c == 0) c = a.data.compareTo(b.data);
                return c != 0 ? c : Long.compare(a.criadaEm, b.criadaEm);
            }
        });
        return saida;
    }

    /** Está para escolher: passaram os 3 dias úteis e há o que ficou dos dias anteriores. */
    static boolean emVolta(Collection<Tarefa> tarefas, LocalDate uso, LocalDate dia) {
        LocalDate desde = ausenteDesde(uso);
        return desde != null && !dia.isBefore(desde) && !atrasadas(tarefas, dia).isEmpty();
    }

    // ---- lista do dia ----

    /** O que falta fazer neste dia, sem as reuniões. Fica de fora o guardado e, enquanto a pessoa não escolhe, o que ficou para trás. */
    static List<Tarefa> pendentesDoDia(Collection<Tarefa> tarefas, Set<String> feitas, LocalDate uso, LocalDate dia) {
        List<Tarefa> saida = new ArrayList<>();
        boolean volta = emVolta(tarefas, uso, dia);
        for (Tarefa t : tarefas) {
            if (t.reuniao || t.guardada || volta && ficouParaTras(t, dia)) continue;
            if ((t.recorrente ? ocorre(t, dia) : pontualEm(t, dia)) && pendente(t, dia, feitas)) saida.add(t);
        }
        return saida;
    }

    /** O horário que vale neste dia: o da tarefa ou, sem ele, o do prazo que vence no dia. */
    static LocalTime horaNoDia(Tarefa t, LocalDate dia) {
        if (t.hora != null || t.prazoData == null || t.prazoHora == null) return t.hora;
        return diaValido(t, t.prazoData).equals(dia) ? t.prazoHora : null;
    }

    // ---- o que toca sozinho: 15 minutos antes, 5 minutos antes e na hora ----

    /** Reunião e tarefa importante com horário, dela ou do prazo. As outras esperam a parada. */
    static boolean tocaSozinha(Tarefa t) {
        return t.reuniao || t.alta() && (t.hora != null || t.prazoData != null && t.prazoHora != null);
    }

    /** Avisos com instante depois de "de" e até "ate", em ordem. Com a pessoa ausente, as atrasadas não tocam. */
    static List<Aviso> avisosEntre(Collection<Tarefa> tarefas, Set<String> feitas, LocalDate uso, long de, long ate, ZoneId zona) {
        List<Aviso> saida = new ArrayList<>();
        LocalDate ausente = ausenteDesde(uso);
        for (Tarefa t : tarefas) if (tocaSozinha(t) && !t.guardada) avisosDaTarefa(saida, t, feitas, ausente, de, ate, zona);
        Collections.sort(saida, new Comparator<Aviso>() {
            @Override public int compare(Aviso a, Aviso b) {
                int c = Long.compare(a.instante, b.instante);
                return c != 0 ? c : a.tarefa.id.compareTo(b.tarefa.id);
            }
        });
        return saida;
    }

    static Aviso proximoAviso(Tarefa t, Set<String> feitas, LocalDate uso, long depois, ZoneId zona) {
        List<Aviso> avisos = avisosEntre(Collections.singletonList(t), feitas, uso, depois, depois + 45 * DIA, zona);
        return avisos.isEmpty() ? null : avisos.get(0);
    }

    private static void avisosDaTarefa(List<Aviso> saida, Tarefa t, Set<String> feitas, LocalDate ausente, long de, long ate, ZoneId zona) {
        LocalDate inicio = dataDe(de, zona);
        LocalDate primeiro = inicio.isAfter(t.data) ? inicio : t.data;
        LocalDate ultimo = dataDe(ate + ANTECEDENCIAS[0] * MINUTO, zona);
        if (!t.porDia()) {
            if (t.concluida) return;
            if (t.hora != null) {
                // Pontual não concluída passa para o dia seguinte no mesmo horário, então avisa todo dia até concluir.
                String tipo = t.cobrada ? Aviso.COBRAR : Aviso.TAREFA;
                for (LocalDate d = primeiro; !d.isAfter(ultimo); d = d.plusDays(1)) {
                    boolean calada = ausente != null && !d.isBefore(ausente) && ficouParaTras(t, d);
                    if (pontualEm(t, d) && !calada) incluir(saida, t, d, t.hora, tipo, de, ate, zona);
                }
            }
            boolean mesmoHorario = t.prazoHora != null && t.prazoHora.equals(t.hora)
                    && t.prazoData != null && !t.prazoData.isBefore(t.data);
            if (t.prazoData != null && t.prazoHora != null && !mesmoHorario) {
                incluir(saida, t, diaValido(t, t.prazoData), t.prazoHora, Aviso.PRAZO, de, ate, zona);
            }
        } else {
            for (LocalDate d = primeiro; !d.isAfter(ultimo); d = d.plusDays(1)) {
                if (ocorre(t, d) && !feitas.contains(idFeita(t.id, d))) incluir(saida, t, d, t.hora, t.reuniao ? Aviso.REUNIAO : Aviso.TAREFA, de, ate, zona);
            }
        }
    }

    /** O dia do prazo que não tem horário, ou null. */
    private static LocalDate diaDoPrazo(Tarefa t) {
        return t.prazoData == null || t.prazoHora != null ? null : diaValido(t, t.prazoData);
    }

    private static void incluir(List<Aviso> saida, Tarefa t, LocalDate dia, LocalTime hora, String tipo, long de, long ate, ZoneId zona) {
        long evento = instante(dia, hora, zona);
        boolean prazoHoje = dia.equals(diaDoPrazo(t));
        for (int minutos : ANTECEDENCIAS) {
            long quando = evento - minutos * MINUTO;
            // Aviso de antes da última mudança na tarefa não vale: ela foi criada ou alterada depois dele.
            if (quando > de && quando <= ate && quando > t.em) saida.add(new Aviso(t, dia, hora, tipo, prazoHoje, quando, evento));
        }
    }

    // ---- paradas das 8h, 13h e 17h ----

    /** Tudo o que falta fazer no dia espera a parada. A importante com horário só entra depois que tocou e ficou sem resposta. */
    private static boolean esperaNaParada(Tarefa t, LocalDate dia, LocalTime parada) {
        if (!tocaSozinha(t)) return true;
        LocalDate marcada = t.recorrente ? dia : diaValido(t, t.hora != null ? t.data : t.prazoData);
        return marcada.isBefore(dia) || marcada.equals(dia) && (t.hora != null ? t.hora : t.prazoHora).isBefore(parada);
    }

    /** Até 5: primeiro as que têm horário antes da próxima parada, na ordem dele; depois por importância e, no empate, a mais antiga. */
    static List<Tarefa> tarefasDaParada(Collection<Tarefa> tarefas, Set<String> feitas, LocalDate uso, final LocalDate dia, LocalTime parada) {
        List<Tarefa> saida = new ArrayList<>();
        for (Tarefa t : pendentesDoDia(tarefas, feitas, uso, dia)) if (esperaNaParada(t, dia, parada)) saida.add(t);
        int qual = Arrays.asList(PARADAS).indexOf(parada);
        final LocalTime proxima = qual + 1 < PARADAS.length ? PARADAS[qual + 1] : null; // depois da última, o dia inteiro
        Collections.sort(saida, new Comparator<Tarefa>() {
            private LocalTime cedo(Tarefa t) {
                LocalTime h = horaNoDia(t, dia);
                return h != null && (proxima == null || h.isBefore(proxima)) ? h : null;
            }
            @Override public int compare(Tarefa a, Tarefa b) {
                LocalTime x = cedo(a);
                LocalTime y = cedo(b);
                if (x == null != (y == null)) return x == null ? 1 : -1;
                int c = x == null ? 0 : x.compareTo(y);
                if (c == 0) c = Integer.compare(a.peso(), b.peso());
                if (c == 0) c = Long.compare(a.criadaEm, b.criadaEm);
                return c != 0 ? c : a.id.compareTo(b.id);
            }
        });
        return saida.size() > VAGAS ? new ArrayList<>(saida.subList(0, VAGAS)) : saida;
    }

    /**
     * As paradas depois de "de" e até "ate" que têm tarefa. Enquanto a pessoa não volta, no lugar delas vem
     * um aviso só, às 8h dos dias úteis, chamando para escolher.
     */
    static List<Parada> paradasEntre(Collection<Tarefa> tarefas, Set<String> feitas, LocalDate uso, long de, long ate, ZoneId zona) {
        List<Parada> saida = new ArrayList<>();
        LocalDate ultimo = dataDe(ate, zona);
        for (LocalDate dia = dataDe(de, zona); !dia.isAfter(ultimo); dia = dia.plusDays(1)) {
            boolean volta = emVolta(tarefas, uso, dia);
            for (LocalTime hora : PARADAS) {
                long quando = instante(dia, hora, zona);
                if (quando <= de || quando > ate) continue;
                if (volta && (!hora.equals(PARADAS[0]) || !diaUtil(dia))) continue;
                List<Tarefa> lista = volta ? atrasadas(tarefas, dia) : tarefasDaParada(tarefas, feitas, uso, dia, hora);
                if (!lista.isEmpty()) saida.add(new Parada(volta, dia, hora, quando, lista));
            }
        }
        return saida;
    }

    /** O que falta responder numa parada que já tocou: sai o que foi resolvido ou respondido em qualquer aparelho. */
    static List<Tarefa> faltaNaParada(Collection<Tarefa> tarefas, Set<String> feitas, LocalDate uso, LocalDate dia, List<String> ids, Set<String> vistas, LocalDate hoje) {
        List<Tarefa> saida = new ArrayList<>();
        if (!dia.equals(hoje)) return saida;
        List<Tarefa> pendentes = pendentesDoDia(tarefas, feitas, uso, hoje);
        for (String id : ids) {
            for (Tarefa t : pendentes) if (t.id.equals(id) && !vistas.contains(id)) saida.add(t);
        }
        return saida;
    }
}
