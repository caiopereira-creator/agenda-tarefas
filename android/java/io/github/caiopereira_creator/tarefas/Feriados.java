package io.github.caiopereira_creator.tarefas;

import java.time.LocalDate;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Set;

/** Feriados nacionais e da Bahia. A mesma lista de web/regras.js, onde está explicado o que entra e o que não entra. */
final class Feriados {
    private static final Set<String> FIXOS = new HashSet<>(Arrays.asList(
            "01-01", "04-21", "05-01", "06-24", "07-02", "09-07", "10-12", "11-02", "11-15", "11-20", "12-25"));

    private Feriados() {}

    static boolean eh(LocalDate dia) {
        return FIXOS.contains(dia.toString().substring(5)) || dia.equals(pascoa(dia.getYear()).minusDays(2)); // Sexta-feira Santa
    }

    private static LocalDate pascoa(int ano) {
        int a = ano % 19, b = ano / 100, c = ano % 100, d = b / 4, e = b % 4;
        int f = (b + 8) / 25, g = (b - f + 1) / 3, h = (19 * a + b - d - g + 15) % 30;
        int i = c / 4, k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = (a + 11 * h + 22 * l) / 451;
        int n = h + l - 7 * m + 114;
        return LocalDate.of(ano, n / 31, n % 31 + 1);
    }
}
