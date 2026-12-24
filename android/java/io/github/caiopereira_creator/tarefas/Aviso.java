package io.github.caiopereira_creator.tarefas;

import java.time.LocalDate;
import java.time.LocalTime;

/** Um aviso: de 15 minutos antes, de 5 minutos antes ou da hora. */
final class Aviso {
    static final String TAREFA = "tarefa";
    static final String COBRAR = "cobrar";
    static final String PRAZO = "prazo";
    static final String REUNIAO = "reuniao";
    static final String NO_DIA = "noDia";               // tarefa sem horário
    static final String PRAZO_DO_DIA = "prazoDoDia";    // prazo sem horário
    static final String COBRAR_NO_DIA = "cobrarNoDia";  // cobrança sem horário

    final Tarefa tarefa;
    final LocalDate dia;
    final LocalTime hora;
    final String tipo;
    final boolean prazoHoje; // o prazo, sem horário, vence no dia deste aviso
    final long instante; // quando avisar
    final long evento;   // horário da tarefa

    Aviso(Tarefa tarefa, LocalDate dia, LocalTime hora, String tipo, boolean prazoHoje, long instante, long evento) {
        this.tarefa = tarefa;
        this.dia = dia;
        this.hora = hora;
        this.tipo = tipo;
        this.prazoHoje = prazoHoje;
        this.instante = instante;
        this.evento = evento;
    }

    String texto(long agora) {
        if (NO_DIA.equals(tipo)) return "É para hoje";
        if (PRAZO_DO_DIA.equals(tipo)) return "O prazo é hoje";
        if (COBRAR_NO_DIA.equals(tipo)) return "Cobrar de novo hoje";
        long falta = Math.round((evento - agora) / 60000.0);
        String quando = falta > 1 ? "faltam " + falta + " minutos"
                : falta == 1 ? "falta 1 minuto"
                : falta == 0 ? "é agora" : "já passou do horário";
        String inicio = COBRAR.equals(tipo) ? "Cobrar de novo às" : PRAZO.equals(tipo) ? "Prazo às" : REUNIAO.equals(tipo) ? "Reunião às" : "Às";
        return inicio + " " + hora + ", " + quando + (prazoHoje ? ". O prazo é hoje" : "");
    }
}
