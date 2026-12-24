package io.github.caiopereira_creator.tarefas;

import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.widget.Toast;

/** Abre o link da reunião no aplicativo dela (Meet, Teams, Zoom) ou no navegador. */
final class Links {
    private Links() {}

    static boolean serve(String link) {
        return link != null && (link.startsWith("https://") || link.startsWith("http://"));
    }

    static void abrir(Context c, String link) {
        if (!serve(link)) return;
        try {
            c.startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(link)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        } catch (ActivityNotFoundException erro) {
            Toast.makeText(c, "Nenhum aplicativo abre este link", Toast.LENGTH_LONG).show();
        }
    }
}
