package io.github.caiopereira_creator.tarefas;

import android.content.Context;
import android.media.Ringtone;
import android.media.RingtoneManager;
import android.net.Uri;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;

/**
 * Os três toques. Reunião e tarefa importante tocam como despertador, cada uma com o som escolhido nos Ajustes;
 * as outras tarefas fazem uma vez o som de notificação do celular.
 * O som escolhido é copiado para dentro do app: assim toca mesmo se o original sair do celular ou antes do primeiro desbloqueio.
 */
final class Toques {
    static final String REUNIAO = "reuniao";
    static final String IMPORTANTE = "importante";
    static final String RAPIDO = "rapido";
    private static final long MAXIMO = 30L * 1024 * 1024;

    private Toques() {}

    static String de(Tarefa t) {
        return t.reuniao ? REUNIAO : t.alta() ? IMPORTANTE : RAPIDO;
    }

    /** O som de quem não escolheu nenhum. */
    static Uri padrao(Context c, String qual) {
        if (REUNIAO.equals(qual)) return doApp(c, qual);
        return RingtoneManager.getDefaultUri(IMPORTANTE.equals(qual) ? RingtoneManager.TYPE_ALARM : RingtoneManager.TYPE_NOTIFICATION);
    }

    /** O som que vem no app: toca se nenhum outro abrir. */
    static Uri doApp(Context c, String qual) {
        return Uri.parse("android.resource://" + c.getPackageName() + "/raw/" + qual); // web/sons
    }

    /** A cópia do som escolhido. */
    static File copia(Context c, String qual) {
        return new File(c.createDeviceProtectedStorageContext().getFilesDir(), "toque-" + qual);
    }

    /** O endereço do som em uso, para a lista de sons abrir com ele marcado. */
    static Uri atual(Context c, String qual) {
        synchronized (Armazem.TRAVA) {
            JSONObject toques = Armazem.abrir(c).optJSONObject("toques");
            JSONObject t = toques == null ? null : toques.optJSONObject(qual);
            return t == null ? padrao(c, qual) : Uri.parse(t.optString("uri"));
        }
    }

    static void escolher(Context c, String qual, Uri som) throws IOException {
        if (som.equals(padrao(c, qual))) {
            voltarAoPadrao(c, qual);
            return;
        }
        File novo = new File(copia(c, qual).getPath() + ".novo");
        long total = 0;
        try (InputStream i = c.getContentResolver().openInputStream(som); FileOutputStream o = new FileOutputStream(novo)) {
            if (i == null) throw new IOException("som vazio");
            byte[] pedaco = new byte[65_536];
            for (int n; (n = i.read(pedaco)) > 0; ) {
                total += n;
                if (total > MAXIMO) throw new IOException("som grande demais");
                o.write(pedaco, 0, n);
            }
        }
        if (total == 0 || !novo.renameTo(copia(c, qual))) throw new IOException("não gravou o som");
        Ringtone toque = RingtoneManager.getRingtone(c, som);
        String nome = toque == null ? null : toque.getTitle(c);
        guardar(c, qual, nome == null || nome.isEmpty() ? "Som escolhido por você" : nome, som);
    }

    static void voltarAoPadrao(Context c, String qual) {
        copia(c, qual).delete();
        guardar(c, qual, null, null);
    }

    private static void guardar(Context c, String qual, String nome, Uri som) {
        synchronized (Armazem.TRAVA) {
            try {
                JSONObject e = Armazem.abrir(c);
                if (!e.has("toques")) e.put("toques", new JSONObject());
                e.getJSONObject("toques").put(qual, nome == null ? null : new JSONObject().put("nome", nome).put("uri", som.toString())); // null tira
                Armazem.gravar(c);
            } catch (JSONException erro) {
                throw new IllegalStateException(erro);
            }
        }
    }
}
