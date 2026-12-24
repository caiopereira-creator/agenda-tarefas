package io.github.caiopereira_creator.tarefas;

import java.time.LocalDate;
import java.time.LocalTime;

/** Um aviso de 15 ou de 5 minutos antes. */
final class Aviso {
    static final String TAREFA = "tarefa";
    static final String COBRAR = "cobrar";
    static final String PRAZO = "prazo";
    static final String REUNIAO = "reuniao";

    final Tarefa tarefa;
    final LocalDate dia;
    final LocalTime hora;
    final String tipo;
    final long instante; // quando avisar
    final long evento;   // horário da tarefa

    Aviso(Tarefa tarefa, LocalDate dia, LocalTime hora, String tipo, long instante, long evento) {
        this.tarefa = tarefa;
        this.dia = dia;
        this.hora = hora;
        this.tipo = tipo;
        this.instante = instante;
        this.evento = evento;
    }

    String texto(long agora) {
        long falta = Math.round((evento - agora) / 60000.0);
        String quando = falta > 1 ? "faltam " + falta + " minutos"
                : falta == 1 ? "falta 1 minuto"
                : falta == 0 ? "é agora" : "já passou do horário";
        String inicio = COBRAR.equals(tipo) ? "Cobrar de novo às" : PRAZO.equals(tipo) ? "Prazo às" : REUNIAO.equals(tipo) ? "Reunião às" : "Às";
        return inicio + " " + hora + ", " + quando;
    }
}
