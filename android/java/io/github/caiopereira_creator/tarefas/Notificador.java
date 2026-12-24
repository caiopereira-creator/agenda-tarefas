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
import java.util.Arrays;
import java.util.List;
import java.util.Set;

/** Monta as notificações. Cada tarefa ou reunião tem no máximo uma na tela, identificada pelo id dela. */
final class Notificador {
    private static final String ALTA = "alta_1";
    private static final String AVISO = "aviso_1";
    private static final String QUIETO = "quieto_1";
    private static final String RESUMO = "resumo_1";
    private static final int ID_RESUMO = 1;
    private static final int LINHAS_RESUMO = 7;

    private Notificador() {}

    static void criarCanais(Context c) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (nm.getNotificationChannel(RESUMO) != null) return; // o último a ser criado: os outros já existem

        NotificationChannel alta = new NotificationChannel(ALTA, "Importância alta", NotificationManager.IMPORTANCE_HIGH);
        alta.setDescription("Toca como despertador");
        alta.setSound(somDeAlarme(c), new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_ALARM)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
        alta.enableVibration(true);
        alta.setVibrationPattern(new long[]{0, 700, 300, 700, 300, 700, 900});

        NotificationChannel aviso = new NotificationChannel(AVISO, "Importância média e baixa", NotificationManager.IMPORTANCE_HIGH);
        aviso.setDescription("Toca uma vez");
        aviso.enableVibration(true);

        NotificationChannel quieto = new NotificationChannel(QUIETO, "Já avisadas", NotificationManager.IMPORTANCE_DEFAULT);
        quieto.setDescription("O aviso continua na tela depois que o alarme para");
        quieto.setSound(null, null);
        quieto.enableVibration(false);

        NotificationChannel resumo = new NotificationChannel(RESUMO, "Resumo da manhã", NotificationManager.IMPORTANCE_DEFAULT);

        List<NotificationChannel> todos = Arrays.asList(alta, aviso, quieto, resumo);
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
        return Uri.parse("android.resource://" + c.getPackageName() + "/" + R.raw.alarme);
    }

    static void avisar(Context c, Aviso a, String responsavel, long agora) {
        criarCanais(c);
        Tarefa t = a.tarefa;
        Bundle dados = new Bundle();
        dados.putString("id", t.id);
        dados.putString("dia", a.dia.toString());
        dados.putString("hora", a.hora.toString());
        dados.putString("tipo", a.tipo);
        dados.putLong("evento", a.evento);
        dados.putString("titulo", t.titulo);
        dados.putString("importancia", t.importancia);
        dados.putBoolean("reuniao", t.reuniao);
        dados.putString("link", t.link);
        dados.putString("responsavel", responsavel);
        dados.putString("local", t.local);
        dados.putLong("avisado", agora);

        Uri chave = Uri.parse("tarefa:" + Uri.encode(t.id) + "/" + a.dia);
        PendingIntent tela = PendingIntent.getActivity(c, 0,
                new Intent(c, AlarmeActivity.class).setData(chave).putExtras(dados).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_NO_USER_ACTION),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        Notification.Builder b = new Notification.Builder(c, t.alta() ? ALTA : AVISO)
                .setSmallIcon(R.drawable.aviso)
                .setColor(c.getColor(t.reuniao ? R.color.roxo : cor(t.importancia)))
                .setContentTitle(t.sinal() + " " + t.titulo)
                .setContentText(a.texto(agora) + detalhe(dados, ". "))
                .setGroup(t.id) // grupo próprio: sem ele, o Android 16 junta as notificações do app e cala a segunda
                .setCategory(t.alta() ? Notification.CATEGORY_ALARM : Notification.CATEGORY_REMINDER)
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .setWhen(agora).setShowWhen(true)
                .setAutoCancel(true)
                .setContentIntent(abrirApp(c))
                .setFullScreenIntent(tela, true)
                .setDeleteIntent(acao(c, Receptor.DISPENSAR, chave, dados))
                .addExtras(dados)
                .addAction(Links.serve(t.link)
                        ? new Notification.Action.Builder(null, "Entrar", entrar(c, chave, dados)).build()
                        : new Notification.Action.Builder(null, "Concluir", acao(c, Receptor.CONCLUIR, chave, dados)).build())
                .addAction(new Notification.Action.Builder(null, "Adiar 10 min", acao(c, Receptor.ADIAR, chave, dados)).build());
        Notification n = b.build();
        if (t.alta()) n.flags |= Notification.FLAG_INSISTENT; // repete o som até alguém responder

        // Número novo a cada aviso: o Android só abre a tela por cima do bloqueio para notificação nova.
        int numero = (int) (agora / 1000L);
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        cancelar(c, t.id);
        nm.notify(t.id, numero, n);
        AlarmeActivity.chegou(dados);
    }

    /** "Responsável: João" ou "Local: Itaberaba"; vazio quando não há nenhum. */
    static String detalhe(Bundle a, String antes) {
        String responsavel = a.getString("responsavel");
        String local = a.getString("local");
        return responsavel != null ? antes + "Responsável: " + responsavel : local != null ? antes + "Local: " + local : "";
    }

    /** O despertador parou: a tarefa continua na tela de bloqueio, sem som. */
    static void silenciar(Context c, String id) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        for (StatusBarNotification s : nm.getActiveNotifications()) {
            if (!id.equals(s.getTag()) || !ALTA.equals(s.getNotification().getChannelId())) continue;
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

    /** Tira da tela o que já foi concluído ou excluído em outro lugar. */
    static void limparResolvidas(Context c) {
        synchronized (Armazem.TRAVA) {
            JSONObject e = Armazem.abrir(c);
            Set<String> feitas = Armazem.feitas(e);
            NotificationManager nm = c.getSystemService(NotificationManager.class);
            for (StatusBarNotification s : nm.getActiveNotifications()) {
                String dia = s.getNotification().extras.getString("dia");
                if (s.getTag() == null || dia == null) continue;
                Tarefa t = Armazem.tarefa(e, s.getTag());
                if (t == null || !Planejador.pendente(t, LocalDate.parse(dia), feitas)) nm.cancel(s.getTag(), s.getId());
            }
        }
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
                .setContentIntent(abrirApp(c))
                .build();
        c.getSystemService(NotificationManager.class).notify(ID_RESUMO, n);
    }

    static int cor(String importancia) {
        return "alta".equals(importancia) ? R.color.alta : "media".equals(importancia) ? R.color.media : R.color.baixa;
    }

    private static PendingIntent abrirApp(Context c) {
        return PendingIntent.getActivity(c, 0, new Intent(c, PrincipalActivity.class),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static PendingIntent entrar(Context c, Uri chave, Bundle dados) {
        Intent i = new Intent(c, EntrarActivity.class).setData(chave).putExtras(dados).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_MULTIPLE_TASK);
        return PendingIntent.getActivity(c, 0, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static PendingIntent acao(Context c, String acao, Uri chave, Bundle dados) {
        Intent i = new Intent(c, Receptor.class).setAction(acao).setData(chave).putExtras(dados).addFlags(Intent.FLAG_RECEIVER_FOREGROUND);
        return PendingIntent.getBroadcast(c, 0, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
}
