package io.github.caiopereira_creator.tarefas;

import android.content.Context;
import android.content.pm.PackageManager;
import android.os.Build;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Conversa com o banco. Mesmo combinado de web/dados.js: envia o que mudou aqui e recebe o que mudou lá. */
final class Sincronizador {
    static final ExecutorService FILA = Executors.newSingleThreadExecutor();
    private static final int DIAS_GUARDADOS = 45;
    static volatile String situacao = "parado"; // parado | sincronizando | sem_internet | erro

    private Sincronizador() {}

    static final class ErroDoBanco extends IOException {
        ErroDoBanco(int codigo) { super("HTTP " + codigo); }
    }

    static String chamar(Context c, String funcao, String corpo) throws IOException {
        String url;
        String chave;
        String quem;
        synchronized (Armazem.TRAVA) {
            JSONObject e = Armazem.abrir(c);
            url = e.optString("url");
            chave = e.optString("chave");
            quem = "MinhasTarefas/" + versao(c) + " (Android " + Build.VERSION.SDK_INT + "; " + Build.MODEL + "; chamado: " + Chamado.situacao(e) + "; falta: " + Ponte.falta(c, e) + ")";
        }
        HttpURLConnection h = (HttpURLConnection) new URL(url + "/rest/v1/rpc/" + funcao).openConnection();
        try {
            h.setRequestMethod("POST");
            h.setConnectTimeout(15_000);
            h.setReadTimeout(20_000);
            h.setDoOutput(true);
            h.setRequestProperty("User-Agent", quem.replaceAll("[^ -~]", "?")); // aparece no registro do banco, para achar problema a distância
            h.setRequestProperty("apikey", chave);
            h.setRequestProperty("Content-Type", "application/json");
            try (OutputStream o = h.getOutputStream()) {
                o.write(corpo.getBytes(StandardCharsets.UTF_8));
            }
            int codigo = h.getResponseCode();
            if (codigo / 100 != 2) throw new ErroDoBanco(codigo);
            try (InputStream i = h.getInputStream()) {
                ByteArrayOutputStream b = new ByteArrayOutputStream();
                byte[] pedaco = new byte[16_384];
                for (int n; (n = i.read(pedaco)) > 0; ) b.write(pedaco, 0, n);
                return new String(b.toByteArray(), StandardCharsets.UTF_8);
            }
        } finally {
            h.disconnect();
        }
    }

    static int versao(Context c) {
        try {
            return c.getPackageManager().getPackageInfo(c.getPackageName(), 0).versionCode;
        } catch (PackageManager.NameNotFoundException erro) {
            throw new IllegalStateException(erro);
        }
    }

    static void emSegundoPlano(Context contexto) {
        final Context c = contexto.getApplicationContext();
        FILA.execute(new Runnable() {
            @Override public void run() { executarOuInsistir(c); }
        });
    }

    /** Se a internet falhar bem nesta hora, o Android tenta de novo logo que der. */
    static void executarOuInsistir(Context c) {
        if (!executar(c)) SincroniaJob.agora(c);
    }

    /** Devolve false se faltou internet, para o Android tentar de novo depois. */
    static synchronized boolean executar(Context c) {
        boolean deuCerto = true;
        try {
            boolean continuar = true;
            for (int i = 0; continuar && i < 30; i++) continuar = umaRodada(c);
            entregarEndereco(c);
            situacao = "parado";
        } catch (ErroDoBanco | JSONException erro) {
            Log.w("Tarefas", "O banco não aceitou a sincronização", erro);
            situacao = "erro";
        } catch (IOException erro) {
            Log.w("Tarefas", "Sem internet para sincronizar: " + erro);
            situacao = "sem_internet";
            deuCerto = false;
        }
        Agendador.processar(c);
        Notificador.limparResolvidas(c);
        Telas.avisar();
        Chamado.pedirEndereco(c);
        return deuCerto;
    }

    /** Diz ao banco onde este celular quer ser chamado quando algo mudar no computador. */
    private static void entregarEndereco(Context c) throws IOException, JSONException {
        JSONObject pedido = new JSONObject();
        synchronized (Armazem.TRAVA) {
            JSONObject e = Armazem.abrir(c);
            String token = Armazem.texto(e, "token");
            if (token == null || !e.has("aviso") || e.optBoolean("avisoEntregue")) return;
            pedido.put("p_token", token).put("p_endereco", e.getString("aviso"));
        }
        if (new JSONObject(chamar(c, "tarefas_avisar_em", pedido.toString())).has("erro")) return;
        synchronized (Armazem.TRAVA) {
            JSONObject e = Armazem.abrir(c);
            if (!pedido.getString("p_token").equals(Armazem.texto(e, "token"))) return; // entrou de novo enquanto esperava
            e.put("avisoEntregue", true);
            Armazem.gravar(c);
        }
    }

    private static boolean umaRodada(Context c) throws IOException, JSONException {
        String token;
        JSONArray enviar = new JSONArray();
        JSONObject pedido = new JSONObject();
        synchronized (Armazem.TRAVA) {
            JSONObject e = Armazem.abrir(c);
            token = Armazem.texto(e, "token");
            if (token == null) return false;
            JSONObject registros = e.getJSONObject("registros");
            for (Iterator<String> ids = registros.keys(); ids.hasNext() && enviar.length() < 300; ) {
                String id = ids.next();
                JSONObject r = registros.getJSONObject(id);
                if (r.optBoolean("sujo")) enviar.put(new JSONObject().put("id", id).put("dados", r.getJSONObject("dados")).put("em", r.getLong("em")));
            }
            pedido.put("p_token", token).put("p_cursor", e.optLong("cursor")).put("p_mudancas", enviar);
        }
        if (!"sincronizando".equals(situacao)) {
            situacao = "sincronizando";
            Telas.avisar();
        }

        JSONObject resposta = new JSONObject(chamar(c, "tarefas_sincronizar", pedido.toString()));

        synchronized (Armazem.TRAVA) {
            JSONObject e = Armazem.abrir(c);
            if (!token.equals(Armazem.texto(e, "token"))) return false; // saiu da conta enquanto esperava
            if (resposta.has("erro")) {
                if (!"sessao_invalida".equals(resposta.getString("erro"))) throw new ErroDoBanco(200);
                e.remove("token");
                Armazem.gravar(c);
                return false;
            }
            JSONObject registros = e.getJSONObject("registros");
            for (int i = 0; i < enviar.length(); i++) {
                JSONObject x = enviar.getJSONObject(i);
                JSONObject local = registros.optJSONObject(x.getString("id"));
                if (local != null && local.getLong("em") == x.getLong("em")) local.remove("sujo");
            }
            JSONArray chegou = resposta.getJSONArray("registros");
            boolean primeiraVez = pedido.getLong("p_cursor") == 0;
            for (int i = 0; i < chegou.length(); i++) {
                JSONObject x = chegou.getJSONObject(i);
                JSONObject local = registros.optJSONObject(x.getString("id"));
                if (local == null || x.getLong("em") > local.getLong("em")) {
                    registros.put(x.getString("id"), new JSONObject().put("dados", x.getJSONObject("dados")).put("em", x.getLong("em")));
                    if (!primeiraVez) e.getJSONObject("novos").put(x.getString("id"), true);
                }
            }
            if (e.optBoolean("avisoEntregue") && !resposta.optBoolean("aviso", true)) Chamado.esquecerEndereco(e);
            e.put("cursor", Math.max(e.optLong("cursor"), resposta.getLong("cursor")));
            e.put("ultimaSync", System.currentTimeMillis());
            limparAntigos(registros);
            Armazem.gravar(c);
            return temSujo(registros);
        }
    }

    private static boolean temSujo(JSONObject registros) {
        for (Iterator<String> ids = registros.keys(); ids.hasNext(); ) {
            if (registros.optJSONObject(ids.next()).optBoolean("sujo")) return true;
        }
        return false;
    }

    /** Concluídas e excluídas há muito tempo saem do celular; no banco elas ficam. */
    private static void limparAntigos(JSONObject registros) throws JSONException {
        ZoneId zona = ZoneId.systemDefault();
        LocalDate limite = LocalDate.now(zona).minusDays(DIAS_GUARDADOS);
        List<String> tirar = new ArrayList<>();
        for (Iterator<String> ids = registros.keys(); ids.hasNext(); ) {
            String id = ids.next();
            JSONObject r = registros.getJSONObject(id);
            JSONObject dados = r.getJSONObject("dados");
            if (r.optBoolean("sujo") || "feita".equals(dados.optString("k"))) continue;
            long fim = dados.optBoolean("excluida") ? r.getLong("em") : dados.isNull("concluidaEm") ? 0 : dados.optLong("concluidaEm");
            if (fim > 0 && Planejador.dataDe(fim, zona).isBefore(limite)) tirar.add(id);
        }
        for (String id : tirar) registros.remove(id);
    }
}
