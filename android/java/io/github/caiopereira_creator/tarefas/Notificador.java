package io.github.caiopereira_creator.tarefas;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.res.AssetFileDescriptor;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Bundle;
import android.service.notification.StatusBarNotification;
import android.util.Log;

import org.json.JSONObject;

import java.io.IOException;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Set;

/** Monta as notificações. Cada tarefa ou reunião tem no máximo uma na tela, identificada pelo id dela; a parada também. */
final class Notificador {
    private static final String ALARME = "alarme_2";
    private static final String RESERVA = "reserva_3";
    private static final String QUIETO = "quieto_1";
    private static final String RESUMO = "resumo_1";
    private static final String SOM = "som_2";
    private static final String[] ANTIGOS = {"alta_1", "aviso_1", "reserva_2"};
    private static final int ID_RESUMO = 1;
    private static final int LINHAS_RESUMO = 7;

    private Notificador() {}

    static void criarCanais(Context c) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (nm.getNotificationChannel(RESERVA) != null) return; // o último a ser criado: os outros já existem
        for (String antigo : ANTIGOS) nm.deleteNotificationChannel(antigo);

        NotificationChannel alarme = new NotificationChannel(ALARME, "Alarme", NotificationManager.IMPORTANCE_HIGH);
        alarme.setDescription("A tarefa na tela. O som é do próprio app, no volume de alarme.");
        alarme.setSound(null, null);
        alarme.enableVibration(false);

        NotificationChannel reserva = new NotificationChannel(RESERVA, "Alarme com som do Android", NotificationManager.IMPORTANCE_HIGH);
        reserva.setDescription("Usado quando o Android não deixa o app tocar");
        reserva.setSound(somDeAlarme(c), new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_ALARM)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
        reserva.enableVibration(true);
        reserva.setVibrationPattern(new long[]{0, 700, 300, 700, 300, 700, 900});

        NotificationChannel quieto = new NotificationChannel(QUIETO, "Já avisadas", NotificationManager.IMPORTANCE_DEFAULT);
        quieto.setDescription("O aviso continua na tela depois que o alarme para");
        quieto.setSound(null, null);
        quieto.enableVibration(false);

        NotificationChannel resumo = new NotificationChannel(RESUMO, "Resumo da manhã", NotificationManager.IMPORTANCE_DEFAULT);
        NotificationChannel som = new NotificationChannel(SOM, "Botão para parar o som", NotificationManager.IMPORTANCE_LOW);

        List<NotificationChannel> todos = Arrays.asList(alarme, quieto, resumo, som, reserva);
        for (NotificationChannel canal : todos) canal.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        nm.createNotificationChannels(todos);
    }

    /** O som de alarme escolhido no celular. Sem nenhum, ou se ele não abrir, o que vem no app: alarme mudo é pior. */
    private static Uri somDeAlarme(Context c) {
        Uri doCelular = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM);
        try (AssetFileDescriptor arquivo = c.getContentResolver().openAssetFileDescriptor(doCelular, "r")) {
            if (arquivo != null) return doCelular;
        } catch (IOException | RuntimeException erro) {
            Log.w("Tarefas", "Celular sem som de alarme; uso o do app", erro);
        }
        return Toques.doApp(c, Toques.IMPORTANTE);
    }

    /** appToca: o som sai do SomService. Senão, quem toca é a notificação. */
    static void avisar(Context c, Aviso a, String responsavel, long agora, boolean appToca) {
        criarCanais(c);
        Tarefa t = a.tarefa;
        Bundle dados = new Bundle();
        dados.putString("id", t.id);
        dados.putString("dia", a.dia.toString());
        dados.putString("hora", a.hora.toString());
        dados.putString("tipo", a.tipo);
        dados.putBoolean("prazoHoje", a.prazoHoje);
        dados.putLong("evento", a.evento);
        dados.putString("titulo", t.titulo);
        dados.putString("importancia", t.importancia);
        dados.putBoolean("reuniao", t.reuniao);
        dados.putBoolean("cobranca", t.cobranca());
        dados.putString("link", t.link);
        dados.putString("responsavel", responsavel);
        dados.putString("local", t.local);
        dados.putLong("avisado", agora);

        Uri chave = Uri.parse("tarefa:" + Uri.encode(t.id) + "/" + a.dia);
        Intent tela = new Intent(c, AlarmeActivity.class).setData(chave).putExtras(dados).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_NO_USER_ACTION);

        Notification.Builder b = new Notification.Builder(c, appToca ? ALARME : RESERVA)
                .setSmallIcon(R.drawable.aviso)
                .setColor(c.getColor(t.reuniao ? R.color.roxo : cor(t.importancia)))
                .setContentTitle(t.sinal() + " " + t.titulo)
                .setContentText(a.texto(agora) + detalhe(dados, ". "))
                .setGroup(t.id) // grupo próprio: sem ele, o Android 16 junta as notificações do app e cala a segunda
                .setCategory(Notification.CATEGORY_ALARM)
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .setWhen(agora).setShowWhen(true)
                .setAutoCancel(true)
                .setContentIntent(abrirApp(c, null))
                .setFullScreenIntent(tela(c, tela), true)
                .setDeleteIntent(acao(c, Receptor.DISPENSAR, chave, dados))
                .addExtras(dados)
                .addAction(Links.serve(t.link)
                        ? new Notification.Action.Builder(null, "Entrar", entrar(c, chave, dados)).build()
                        : t.cobranca()
                        ? new Notification.Action.Builder(null, "Cobrar agora", tela(c, RespostaActivity.cobrar(c, t.id))).build()
                        : new Notification.Action.Builder(null, "Concluir", acao(c, Receptor.CONCLUIR, chave, dados)).build())
                .addAction(new Notification.Action.Builder(null, "Adiar 10 min", acao(c, Receptor.ADIAR, chave, dados)).build());
        Notification n = b.build();
        if (!appToca) n.flags |= Notification.FLAG_INSISTENT; // repete o som até alguém responder

        // Número novo a cada aviso: o Android só abre a tela por cima do bloqueio para notificação nova.
        int numero = (int) (agora / 1000L);
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        cancelar(c, t.id);
        nm.notify(t.id, numero, n);
        AlarmeActivity.chegou(dados);
        abrirTela(c, tela);
    }

    /**
     * Com o celular em uso, o Android sozinho só mostraria o aviso flutuante. Abre se o app estiver
     * aberto ou com "Sobrepor a outros apps" liberado; senão, o Android ignora este pedido.
     */
    private static void abrirTela(Context c, Intent tela) {
        try {
            c.startActivity(tela);
        } catch (RuntimeException erro) {
            Log.w("Tarefas", "O celular não deixou abrir a tela do alarme", erro);
        }
    }

    // ---- parada ----

    /** Uma notificação só, com a tela de resposta também por cima do bloqueio. Na volta, ela chama para escolher no app. */
    static void parada(Context c, Parada p, List<Tarefa> falta, long agora, boolean appToca) {
        criarCanais(c);
        cancelar(c, Parada.AVISO);
        Intent tela = p.volta ? null : RespostaActivity.parada(c, chave(p));
        Notification.Builder b = montarParada(c, p, falta, appToca ? ALARME : RESERVA).setWhen(agora).setShowWhen(true);
        if (tela != null) b.setFullScreenIntent(tela(c, tela), true);
        c.getSystemService(NotificationManager.class).notify(Parada.AVISO, (int) (agora / 1000L), b.build());
        if (tela != null) abrirTela(c, tela);
    }

    private static Uri chave(Parada p) {
        return Uri.parse("parada:" + p.dia + "/" + p.hora);
    }

    private static Notification.Builder montarParada(Context c, Parada p, List<Tarefa> falta, String canal) {
        StringBuilder nomes = new StringBuilder();
        for (int i = 0; i < falta.size(); i++) nomes.append(i == 0 ? "" : i == falta.size() - 1 ? " e " : ", ").append(falta.get(i).titulo);
        int n = falta.size();
        String texto = p.volta ? (n == 1 ? "1 tarefa ficou" : n + " tarefas ficaram") + " dos dias anteriores. Até você escolher, elas não tocam."
                : (n == 1 ? "1 tarefa: " : n + " tarefas: ") + nomes;
        PendingIntent abrir = p.volta ? abrirApp(c, PrincipalActivity.ESCOLHER) : tela(c, RespostaActivity.parada(c, chave(p)));
        return new Notification.Builder(c, canal)
                .setSmallIcon(R.drawable.aviso)
                .setColor(c.getColor(R.color.roxo))
                .setContentTitle(p.volta ? "Escolha o que fica para hoje" : p.nome())
                .setContentText(texto)
                .setStyle(new Notification.BigTextStyle().bigText(texto))
                .setGroup(Parada.AVISO)
                .setCategory(Notification.CATEGORY_ALARM)
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .setAutoCancel(p.volta) // na parada ela só sai quando tudo for respondido
                .setContentIntent(abrir)
                .setDeleteIntent(acao(c, Receptor.FECHAR_PARADA, chave(p), new Bundle()))
                .addAction(new Notification.Action.Builder(null, p.volta ? "Escolher" : "Responder", abrir).build());
    }

    /** O que foi respondido aqui ou no computador sai do aviso; respondeu tudo, o aviso sai da tela. */
    private static void conferirParada(Context c, JSONObject e) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        for (StatusBarNotification s : nm.getActiveNotifications()) {
            if (!Parada.AVISO.equals(s.getTag())) continue;
            Parada p = Parada.ler(e);
            List<Tarefa> falta = p == null ? new ArrayList<Tarefa>() : Armazem.falta(e, p);
            if (falta.isEmpty()) {
                nm.cancel(s.getTag(), s.getId());
                continue;
            }
            Notification nova = montarParada(c, p, falta, s.getNotification().getChannelId()).setWhen(s.getNotification().when).setShowWhen(true).setOnlyAlertOnce(true).build();
            boolean igual = nova.extras.getCharSequence(Notification.EXTRA_TEXT, "").toString().contentEquals(s.getNotification().extras.getCharSequence(Notification.EXTRA_TEXT, ""));
            if (!igual) nm.notify(s.getTag(), s.getId(), nova);
        }
    }

    /** A notificação que o Android exige de quem toca com o app fechado. Serve para parar o som. */
    static Notification tocando(Context c) {
        criarCanais(c);
        Intent parar = new Intent(c, Receptor.class).setAction(Receptor.PARAR).addFlags(Intent.FLAG_RECEIVER_FOREGROUND);
        PendingIntent toque = PendingIntent.getBroadcast(c, 0, parar, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        return new Notification.Builder(c, SOM)
                .setSmallIcon(R.drawable.aviso)
                .setColor(c.getColor(R.color.roxo))
                .setGroup(SOM)
                .setContentTitle("Alarme tocando")
                .setContentText("Toque para parar o som")
                .setVisibility(Notification.VISIBILITY_SECRET)
                .setOngoing(true)
                .setContentIntent(toque)
                .build();
    }

    /** "Responsável: João" ou "Local: Itaberaba"; vazio quando não há nenhum. */
    static String detalhe(Bundle a, String antes) {
        String responsavel = a.getString("responsavel");
        String local = a.getString("local");
        return responsavel != null ? antes + "Responsável: " + responsavel : local != null ? antes + "Local: " + local : "";
    }

    /** Tira o aviso flutuante e deixa só a notificação, sem som: na tela de bloqueio, ou embaixo da tela de alarme. */
    static void silenciar(Context c, String id) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        for (StatusBarNotification s : nm.getActiveNotifications()) {
            String canal = s.getNotification().getChannelId();
            if (!id.equals(s.getTag()) || !ALARME.equals(canal) && !RESERVA.equals(canal)) continue;
            Notification.Builder b = Notification.Builder.recoverBuilder(c, s.getNotification())
                    .setChannelId(QUIETO)
                    .setFullScreenIntent(null, false);
            Notification n = b.build();
            n.flags &= ~Notification.FLAG_INSISTENT;
            nm.cancel(s.getTag(), s.getId());
            nm.notify(id, 0, n);
        }
    }

    static void cancelar(Context c, String id) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        for (StatusBarNotification s : nm.getActiveNotifications()) {
            if (id.equals(s.getTag())) nm.cancel(s.getTag(), s.getId());
        }
    }

    /** Tira da tela, e cala, o que já foi concluído ou excluído em outro lugar. */
    static void limparResolvidas(Context c) {
        List<String> resolvidas = new ArrayList<>();
        synchronized (Armazem.TRAVA) {
            JSONObject e = Armazem.abrir(c);
            Set<String> feitas = Armazem.feitas(e);
            NotificationManager nm = c.getSystemService(NotificationManager.class);
            for (StatusBarNotification s : nm.getActiveNotifications()) {
                String dia = s.getNotification().extras.getString("dia");
                if (s.getTag() == null || dia == null || Tarefa.TESTE.equals(s.getTag())) continue;
                Tarefa t = Armazem.tarefa(e, s.getTag());
                // Mudou depois do aviso, como num novo prazo: a pessoa já viu, e o que ele diz não vale mais.
                boolean mudou = t != null && t.em > s.getNotification().extras.getLong("avisado");
                if (t != null && !mudou && Planejador.pendente(t, LocalDate.parse(dia), feitas)) continue;
                nm.cancel(s.getTag(), s.getId());
                resolvidas.add(s.getTag());
            }
            conferirParada(c, e);
        }
        for (String id : resolvidas) Acoes.esquecerToque(c, id);
        AlarmeActivity.conferir();
    }

    static void resumo(Context c, List<Tarefa> tarefas) {
        if (tarefas.isEmpty()) return;
        criarCanais(c);
        int reunioes = 0;
        for (Tarefa t : tarefas) if (t.reuniao) reunioes++;
        String deReunioes = reunioes == 0 ? "" : reunioes == 1 ? "1 reunião" : reunioes + " reuniões";
        int sobra = tarefas.size() - reunioes;
        String deTarefas = sobra == 0 ? "" : sobra == 1 ? "1 tarefa" : sobra + " tarefas";
        String titulo = "Hoje: " + deReunioes + (reunioes > 0 && sobra > 0 ? " e " : "") + deTarefas;
        Notification.InboxStyle lista = new Notification.InboxStyle().setBigContentTitle(titulo);
        StringBuilder curto = new StringBuilder();
        for (int i = 0; i < tarefas.size(); i++) {
            Tarefa t = tarefas.get(i);
            if (i < LINHAS_RESUMO) lista.addLine(t.sinal() + " " + (t.hora == null ? "" : t.hora + " ") + t.titulo);
            if (i < 3) curto.append(i == 0 ? "" : ", ").append(t.titulo);
        }
        if (tarefas.size() > LINHAS_RESUMO) lista.setSummaryText("e mais " + (tarefas.size() - LINHAS_RESUMO));
        Notification n = new Notification.Builder(c, RESUMO)
                .setSmallIcon(R.drawable.aviso)
                .setColor(c.getColor(R.color.roxo))
                .setGroup(RESUMO)
                .setContentTitle(titulo)
                .setContentText(curto)
                .setStyle(lista)
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .setAutoCancel(true)
                .setContentIntent(abrirApp(c, null))
                .build();
        c.getSystemService(NotificationManager.class).notify(ID_RESUMO, n);
    }

    static int cor(String importancia) {
        return "alta".equals(importancia) ? R.color.alta : "media".equals(importancia) ? R.color.media : R.color.baixa;
    }

    private static PendingIntent abrirApp(Context c, String acao) {
        return tela(c, new Intent(c, PrincipalActivity.class).setAction(acao));
    }

    private static PendingIntent tela(Context c, Intent i) {
        return PendingIntent.getActivity(c, 0, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static PendingIntent entrar(Context c, Uri chave, Bundle dados) {
        return tela(c, new Intent(c, EntrarActivity.class).setData(chave).putExtras(dados).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_MULTIPLE_TASK));
    }

    private static PendingIntent acao(Context c, String acao, Uri chave, Bundle dados) {
        Intent i = new Intent(c, Receptor.class).setAction(acao).setData(chave).putExtras(dados).addFlags(Intent.FLAG_RECEIVER_FOREGROUND);
        return PendingIntent.getBroadcast(c, 0, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
}
