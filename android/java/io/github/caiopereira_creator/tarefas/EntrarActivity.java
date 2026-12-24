package io.github.caiopereira_creator.tarefas;

import android.app.Activity;
import android.os.Bundle;

/**
 * O botão Entrar da notificação. Não mostra nada: marca que você entrou, para o próximo aviso não tocar
 * no meio da reunião, e abre o link. Precisa ser uma tela porque o Android não deixa um botão abrir outro app direto.
 */
public final class EntrarActivity extends Activity {
    @Override
    protected void onCreate(Bundle guardado) {
        super.onCreate(guardado);
        Bundle a = getIntent().getExtras();
        if (a != null && a.getString("id") != null) {
            Acoes.concluir(this, a.getString("id"), a.getString("dia"));
            Links.abrir(this, a.getString("link"));
        }
        finish();
    }
}
