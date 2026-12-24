package io.github.caiopereira_creator.tarefas;

import android.content.Context;
import android.util.AtomicFile;
import android.util.Log;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.Iterator;
import java.util.List;
import java.util.Set;

/**
 * Tudo o que o app guarda no celular, num arquivo só. Use sempre dentro de synchronized (Armazem.TRAVA).
 * Fica na área que o Android libera antes do primeiro desbloqueio, para o alarme tocar
 * mesmo que o celular tenha reiniciado sozinho de madrugada.
 */
final class Armazem {
    static final Object TRAVA = new Object();
    static final String RESUMO_PADRAO = "07:00";
    private static JSONObject estado;

    private Armazem() {}

    private static AtomicFile arquivo(Context c) {
        return new AtomicFile(new File(c.createDeviceProtectedStorageContext().getFilesDir(), "estado.json"));
    }

    static JSONObject abrir(Context c) {
        if (estado != null) return estado;
        JSONObject e = null;
        AtomicFile a = arquivo(c);
        if (a.getBaseFile().exists()) {
            try {
                e = new JSONObject(new String(a.readFully(), StandardCharsets.UTF_8));
            } catch (IOException | JSONException erro) {
                Log.e("Tarefas", "Arquivo de tarefas ilegível; o banco devolve tudo na próxima entrada", erro);
            }
        }
        estado = e != null ? e : new JSONObject();
        try {
            if (!estado.has("registros")) estado.put("registros", new JSONObject());
            if (!estado.has("sonecas")) estado.put("sonecas", new JSONObject());
            if (!estado.has("tocando")) estado.put("tocando", new JSONObject());
            if (!estado.has("novos")) estado.put("novos", new JSONObject());       // chegaram do computador e ainda não foram conferidos
            if (!estado.has("avisados")) estado.put("avisados", new JSONObject()); // o último aviso de cada tarefa que já tocou aqui
            if (!estado.has("resumo")) estado.put("resumo", RESUMO_PADRAO);
            if (!estado.has("ultimo")) estado.put("ultimo", System.currentTimeMillis());
        } catch (JSONException erro) {
            throw new IllegalStateException(erro);
        }
        return estado;
    }

    static void gravar(Context c) {
        AtomicFile a = arquivo(c);
        FileOutputStream saida = null;
        try {
            saida = a.startWrite();
            saida.write(estado.toString().getBytes(StandardCharsets.UTF_8));
            a.finishWrite(saida);
        } catch (IOException erro) {
            Log.e("Tarefas", "Não consegui gravar", erro);
            if (saida != null) a.failWrite(saida);
        }
    }

    /** Muda um registro e marca para enviar ao banco. */
    static void mudar(JSONObject estado, String id, JSONObject dados) throws JSONException {
        JSONObject registros = estado.getJSONObject("registros");
        JSONObject anterior = registros.optJSONObject(id);
        // Quem muda depois de ver a versão anterior sempre vence, mesmo com o relógio atrasado.
        long em = Math.max(System.currentTimeMillis(), anterior == null ? 0 : anterior.getLong("em") + 1);
        registros.put(id, new JSONObject().put("dados", dados).put("em", em).put("sujo", true));
    }

    static List<Tarefa> tarefas(JSONObject estado) {
        List<Tarefa> saida = new ArrayList<>();
        JSONObject registros = estado.optJSONObject("registros");
        for (Iterator<String> ids = registros.keys(); ids.hasNext(); ) {
            String id = ids.next();
            JSONObject r = registros.optJSONObject(id);
            try {
                Tarefa t = Tarefa.de(id, r.getJSONObject("dados"), r.getLong("em"));
                if (t != null) saida.add(t);
            } catch (JSONException | RuntimeException erro) {
                Log.w("Tarefas", "Registro ignorado: " + id, erro); // um registro estragado não pode calar os outros alarmes
            }
        }
        return saida;
    }

    static Tarefa tarefa(JSONObject estado, String id) {
        JSONObject r = estado.optJSONObject("registros").optJSONObject(id);
        if (r == null) return null;
        try {
            return Tarefa.de(id, r.getJSONObject("dados"), r.getLong("em"));
        } catch (JSONException | RuntimeException erro) {
            return null;
        }
    }

    /** Nome do responsável, ou null se a tarefa não tem ou se ele foi excluído. */
    static String nome(JSONObject estado, String idPessoa) {
        JSONObject r = idPessoa == null ? null : estado.optJSONObject("registros").optJSONObject(idPessoa);
        JSONObject dados = r == null ? null : r.optJSONObject("dados");
        return dados == null || !"pessoa".equals(dados.optString("k")) || dados.optBoolean("excluida") ? null : texto(dados, "nome");
    }

    static Set<String> feitas(JSONObject estado) {
        Set<String> saida = new HashSet<>();
        JSONObject registros = estado.optJSONObject("registros");
        for (Iterator<String> ids = registros.keys(); ids.hasNext(); ) {
            String id = ids.next();
            JSONObject dados = registros.optJSONObject(id).optJSONObject("dados");
            if (dados != null && "feita".equals(dados.optString("k")) && dados.optBoolean("feita")) saida.add(id);
        }
        return saida;
    }

    static String texto(JSONObject o, String campo) {
        return o.isNull(campo) ? null : o.optString(campo);
    }
}
