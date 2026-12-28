package io.github.caiopereira_creator.tarefas;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;

/** Recebe o alarme do Android, os botões da notificação e os avisos de que o celular ligou ou mudou de hora. */
public final class Receptor extends BroadcastReceiver {
    static final String TIQUE = "io.github.caiopereira_creator.tarefas.TIQUE";
    static final String CONCLUIR = "io.github.caiopereira_creator.tarefas.CONCLUIR";
    static final String ADIAR = "io.github.caiopereira_creator.tarefas.ADIAR";
    static final String DISPENSAR = "io.github.caiopereira_creator.tarefas.DISPENSAR";
    static final String PARAR = "io.github.caiopereira_creator.tarefas.PARAR";
    static final String FECHAR_PARADA = "io.github.caiopereira_creator.tarefas.FECHAR_PARADA";

    @Override
    public void onReceive(Context c, Intent i) {
        String acao = i.getAction() == null ? "" : i.getAction();
        Bundle dados = i.getExtras();
        switch (acao) {
            case CONCLUIR:
                Acoes.concluir(c, dados.getString("id"), dados.getString("dia"));
                break;
            case ADIAR:
                Acoes.adiar(c, dados);
                AlarmeActivity.tirar(dados.getString("id"));
                break;
            case DISPENSAR:
                Acoes.esquecerToque(c, dados.getString("id"));
                AlarmeActivity.tirar(dados.getString("id"));
                break;
            case PARAR:
                Acoes.calarTudo(c);
                break;
            case FECHAR_PARADA:
                Acoes.fecharParada(c);
                break;
            case Intent.ACTION_BOOT_COMPLETED:
            case Intent.ACTION_MY_PACKAGE_REPLACED:
                SincroniaJob.garantir(c);
                Agendador.processar(c);
                break;
            default: // TIQUE, celular ligado e ainda bloqueado, relógio ou fuso mudado
                Agendador.processar(c);
                Telas.avisar();
        }
    }
}
