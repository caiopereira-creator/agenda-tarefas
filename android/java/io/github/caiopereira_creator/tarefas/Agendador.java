package io.github.caiopereira_creator.tarefas;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.util.Log;

import org.json.JSONException;
import org.json.JSONObject;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * O relógio do app. Fica sempre um único alarme marcado no Android, para o próximo acontecimento;
 * quando ele chega, processar() solta o que venceu e marca o seguinte.
 */
final class Agendador {
    static final long SONECA = 10 * Planejador.MINUTO;
    private static final long TOQUE = Planejador.MINUTO;            // quanto tempo reunião e tarefa importante tocam, se ninguém responder
    private static final long TOQUE_RAPIDO = 20_000L;               // o som da parada é curto; o aviso flutuante fica este tempo
    private static final long TOLERANCIA = 10 * Planejador.MINUTO;  // aviso atrasado ainda vale até aqui depois do horário
    private static final long PARADA_ATRASADA = 60 * Planejador.MINUTO;
    private static final long RESUMO_ATRASADO = 4 * 60 * Planejador.MINUTO;
    private static final long FOLGA = 1_000L;

    private Agendador() {}

    /** Pode ser chamado a qualquer momento: ao abrir, depois de mudar uma tarefa, ao ligar o celular. */
    static void processar(Context c) {
        synchronized (Armazem.TRAVA) {
            try {
                JSONObject e = Armazem.abrir(c);
                if (e.getJSONObject("registros").length() == 0 && !e.has("teste") && e.getJSONObject("tocando").length() == 0) {
                    e.put("ultimo", System.currentTimeMillis());
                    Armazem.gravar(c);
                    c.getSystemService(AlarmManager.class).cancel(tique(c));
                    return;
                }
                long agora = System.currentTimeMillis();
                long ate = agora + FOLGA;
                ZoneId zona = ZoneId.systemDefault();
                List<Tarefa> tarefas = Armazem.tarefas(e);
                Set<String> feitas = Armazem.feitas(e);
                LocalDate uso = Armazem.uso(e);
                soltarAvisos(c, e, tarefas, feitas, uso, agora, ate, zona);
                soltarResumo(c, e, tarefas, feitas, uso, agora, ate, zona);
                e.put("ultimo", ate);
                Armazem.gravar(c);
                marcarProximo(c, e, tarefas, feitas, uso, agora, ate, zona);
            } catch (JSONException erro) {
                Log.e("Tarefas", "Não consegui processar os alarmes", erro);
            }
        }
    }

    private static void soltarAvisos(Context c, JSONObject e, List<Tarefa> tarefas, Set<String> feitas, LocalDate uso, long agora, long ate, ZoneId zona) throws JSONException {
        long de = e.optLong("ultimo", agora);
        if (de > ate) de = agora; // o relógio do celular voltou
        de = Math.max(de, agora - Planejador.DIA);

        Map<String, Aviso> avisar = new LinkedHashMap<>(); // um por tarefa: vale o mais recente
        for (Aviso a : Planejador.avisosEntre(tarefas, feitas, uso, de, ate, zona)) {
            if (a.evento > agora - TOLERANCIA) avisar.put(a.tarefa.id, a);
        }
        Parada parada = null; // se o celular ficou desligado, vale a última
        for (Parada p : Planejador.paradasEntre(tarefas, feitas, uso, de, ate, zona)) if (p.instante > agora - PARADA_ATRASADA) parada = p;
        List<Tarefa> falta = parada == null ? null : Armazem.falta(e, parada);
        if (parada != null && falta.isEmpty()) parada = null; // já foi respondida no computador

        // Acabou de chegar do computador: se um aviso venceu no caminho, toca agora em vez de se perder.
        JSONObject avisados = e.getJSONObject("avisados");
        for (String id : chaves(e.getJSONObject("novos"))) {
            Tarefa t = Armazem.tarefa(e, id);
            if (t == null) continue;
            long desde = Math.max(avisados.optLong(id), agora - 2 * TOLERANCIA - 5 * Planejador.MINUTO);
            for (Aviso a : Planejador.avisosEntre(Collections.singletonList(t), feitas, uso, desde, ate, zona)) {
                if (a.evento > agora - TOLERANCIA) avisar.put(id, a);
            }
        }
        e.put("novos", new JSONObject());

        JSONObject sonecas = e.getJSONObject("sonecas");
        for (String id : chaves(sonecas)) {
            JSONObject s = sonecas.getJSONObject(id);
            Tarefa t = Armazem.tarefa(e, id);
            LocalDate dia = LocalDate.parse(s.getString("dia"));
            long quando = s.getLong("quando");
            boolean vale = t != null && t.em < s.getLong("criada") && Planejador.tocaSozinha(t) && Planejador.pendente(t, dia, feitas) && quando > agora - 60 * Planejador.MINUTO;
            if (!vale) {
                sonecas.remove(id);
            } else if (quando > ate) {
                avisar.remove(id); // adiada: fica quieta até lá
            } else {
                sonecas.remove(id);
                avisar.put(id, new Aviso(t, dia, LocalTime.parse(s.getString("hora")), s.getString("tipo"), s.optBoolean("prazoHoje"), quando, s.getLong("evento")));
            }
        }

        if (e.has("teste") && e.getLong("teste") <= ate) {
            e.remove("teste");
            LocalTime daquiA15 = Instant.ofEpochMilli(agora + 15 * Planejador.MINUTO).atZone(zona).toLocalTime().truncatedTo(ChronoUnit.MINUTES);
            Tarefa t = Tarefa.deTeste(Planejador.dataDe(agora, zona), daquiA15, Toques.REUNIAO.equals(e.optString("testeToque")));
            avisar.put(t.id, new Aviso(t, t.data, daquiA15, t.reuniao ? Aviso.REUNIAO : Aviso.TAREFA, false, agora, agora + 15 * Planejador.MINUTO));
        }

        JSONObject tocando = e.getJSONObject("tocando");
        // Importância alta primeiro: o Android cala a segunda notificação do mesmo app no mesmo segundo.
        List<Aviso> fila = new ArrayList<>(avisar.values());
        Collections.sort(fila, new Comparator<Aviso>() {
            @Override public int compare(Aviso a, Aviso b) { return Integer.compare(a.tarefa.peso(), b.tarefa.peso()); }
        });
        for (String id : chaves(avisados)) if (avisados.getLong(id) < agora - Planejador.DIA) avisados.remove(id);
        for (Aviso a : fila) {
            avisados.put(a.tarefa.id, a.instante);
            tocando.put(a.tarefa.id, agora + TOQUE);
        }
        if (parada != null) {
            e.put("parada", parada.guardar());
            tocando.put(Parada.AVISO, agora + TOQUE_RAPIDO);
        }
        boolean chegou = !fila.isEmpty() || parada != null;
        boolean appToca = chegou && SomService.tocar(c, fimDoToque(tocando), toqueDaVez(e));
        if (parada != null) Notificador.parada(c, parada, falta, agora, appToca); // antes dos outros: o alarme fica por cima dela
        for (Aviso a : fila) Notificador.avisar(c, a, Armazem.nome(e, a.tarefa.responsavel), agora, appToca);
        for (String id : chaves(tocando)) {
            if (tocando.getLong(id) <= ate) {
                tocando.remove(id);
                Notificador.silenciar(c, id);
            }
        }
        if (!chegou) SomService.ajustar(fimDoToque(tocando), toqueDaVez(e));
        if (parada != null) Sincronizador.emSegundoPlano(c); // o que já foi feito no computador sai da parada em seguida
    }

    /** Se mais de um aviso está tocando, vale o da reunião; depois, o da tarefa importante. */
    private static String toqueDaVez(JSONObject e) {
        String toque = Toques.RAPIDO;
        for (String id : chaves(e.optJSONObject("tocando"))) {
            if (Parada.AVISO.equals(id)) continue;
            Tarefa t = Armazem.tarefa(e, id);
            String deste = t == null ? e.optString("testeToque") : Toques.de(t); // sem tarefa é o teste do alarme
            if (Toques.REUNIAO.equals(deste)) return deste;
            if (Toques.IMPORTANTE.equals(deste)) toque = deste;
        }
        return toque;
    }

    private static long fimDoToque(JSONObject tocando) {
        long fim = 0;
        for (String id : chaves(tocando)) fim = Math.max(fim, tocando.optLong(id));
        return fim;
    }

    /** Alguém respondeu a um dos avisos: o som para ou continua só pelos outros. */
    static void ajustarSom(Context c) {
        synchronized (Armazem.TRAVA) {
            JSONObject e = Armazem.abrir(c);
            SomService.ajustar(fimDoToque(e.optJSONObject("tocando")), toqueDaVez(e));
        }
    }

    /** A tela de alarme abriu: com o app à vista, o Android sempre deixa tocar. */
    static void tocarComTela(Context c) {
        synchronized (Armazem.TRAVA) {
            JSONObject e = Armazem.abrir(c);
            long fim = fimDoToque(e.optJSONObject("tocando"));
            String toque = toqueDaVez(e);
            if (fim > System.currentTimeMillis() && !SomService.ligado() && !SomService.jaSoou(fim, toque)) SomService.tocar(c, fim, toque);
        }
    }

    /** Dispara um alarme de mentira daqui a pouco, para conferir se o celular está liberado. */
    static void testar(Context c, String toque, long daqui) {
        synchronized (Armazem.TRAVA) {
            try {
                Armazem.abrir(c).put("teste", System.currentTimeMillis() + daqui).put("testeToque", toque);
                Armazem.gravar(c);
            } catch (JSONException erro) {
                Log.e("Tarefas", "testar", erro);
            }
        }
        processar(c);
    }

    private static void soltarResumo(Context c, JSONObject e, List<Tarefa> tarefas, Set<String> feitas, LocalDate uso, long agora, long ate, ZoneId zona) throws JSONException {
        String hora = e.optString("resumo");
        if (hora.isEmpty()) return;
        LocalDate hoje = Planejador.dataDe(agora, zona);
        long quando = Planejador.instante(hoje, LocalTime.parse(hora), zona);
        if (hoje.toString().equals(e.optString("resumoDia")) || quando > ate) return;
        e.put("resumoDia", hoje.toString());
        if (agora < quando + RESUMO_ATRASADO) Notificador.resumo(c, deHoje(tarefas, feitas, uso, hoje));
    }

    /** O que falta fazer hoje: com horário primeiro, depois por importância. */
    private static List<Tarefa> deHoje(List<Tarefa> tarefas, Set<String> feitas, LocalDate uso, LocalDate hoje) {
        List<Tarefa> saida = Planejador.pendentesDoDia(tarefas, feitas, uso, hoje);
        for (Tarefa t : tarefas) if (t.reuniao && Planejador.ocorre(t, hoje) && Planejador.pendente(t, hoje, feitas)) saida.add(t);
        Collections.sort(saida, new Comparator<Tarefa>() {
            @Override public int compare(Tarefa a, Tarefa b) {
                if (a.hora == null ? b.hora != null : !a.hora.equals(b.hora)) {
                    return a.hora == null ? 1 : b.hora == null ? -1 : a.hora.compareTo(b.hora);
                }
                int c = Integer.compare(a.peso(), b.peso());
                return c != 0 ? c : Long.compare(a.criadaEm, b.criadaEm);
            }
        });
        return saida;
    }

    private static void marcarProximo(Context c, JSONObject e, List<Tarefa> tarefas, Set<String> feitas, LocalDate uso, long agora, long ate, ZoneId zona) throws JSONException {
        long proximo = agora + Planejador.DIA; // no mínimo uma conferida por dia
        boolean despertador = false;
        JSONObject sonecas = e.getJSONObject("sonecas");
        for (Tarefa t : tarefas) {
            long depois = ate;
            JSONObject s = sonecas.optJSONObject(t.id);
            if (s != null) {
                long quando = s.getLong("quando");
                depois = Math.max(ate, quando + Planejador.MINUTO / 2);
                if (quando < proximo) { proximo = quando; despertador = true; }
            }
            Aviso a = Planejador.proximoAviso(t, feitas, uso, depois, zona);
            if (a != null && a.instante < proximo) { proximo = a.instante; despertador = true; }
        }
        List<Parada> paradas = Planejador.paradasEntre(tarefas, feitas, uso, ate, agora + Planejador.DIA, zona);
        if (!paradas.isEmpty() && paradas.get(0).instante < proximo) { proximo = paradas.get(0).instante; despertador = true; }
        if (e.has("teste") && e.getLong("teste") < proximo) { proximo = e.getLong("teste"); despertador = true; }
        JSONObject tocando = e.getJSONObject("tocando");
        for (String id : chaves(tocando)) {
            if (tocando.getLong(id) < proximo) { proximo = tocando.getLong(id); despertador = false; }
        }
        String hora = e.optString("resumo");
        if (!hora.isEmpty()) {
            LocalDate hoje = Planejador.dataDe(agora, zona);
            LocalDate dia = hoje.toString().equals(e.optString("resumoDia")) ? hoje.plusDays(1) : hoje;
            long quando = Planejador.instante(dia, LocalTime.parse(hora), zona);
            if (quando > ate && quando < proximo) { proximo = quando; despertador = false; }
        }

        AlarmManager alarmes = c.getSystemService(AlarmManager.class);
        try {
            if (despertador) {
                // É o tipo de alarme dos despertadores: toca na hora mesmo com o celular em economia de energia.
                PendingIntent abrir = PendingIntent.getActivity(c, 0, new Intent(c, PrincipalActivity.class), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
                alarmes.setAlarmClock(new AlarmManager.AlarmClockInfo(proximo, abrir), tique(c));
            } else {
                alarmes.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, proximo, tique(c));
            }
        } catch (SecurityException erro) { // Android 12 com "Alarmes e lembretes" desligado
            alarmes.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, proximo, tique(c));
        }
    }

    private static PendingIntent tique(Context c) {
        Intent i = new Intent(c, Receptor.class).setAction(Receptor.TIQUE).addFlags(Intent.FLAG_RECEIVER_FOREGROUND);
        return PendingIntent.getBroadcast(c, 0, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static List<String> chaves(JSONObject o) {
        List<String> saida = new ArrayList<>();
        for (Iterator<String> i = o.keys(); i.hasNext(); ) saida.add(i.next());
        return saida;
    }
}
