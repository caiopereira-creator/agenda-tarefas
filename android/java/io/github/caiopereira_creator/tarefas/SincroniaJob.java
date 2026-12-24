package io.github.caiopereira_creator.tarefas;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import android.os.Build;

/** Sincroniza com o app fechado: a cada 15 minutos (o mínimo do Android) e logo depois de uma mudança. */
public final class SincroniaJob extends JobService {
    private static final int PERIODICO = 1;
    private static final int AGORA = 2;

    static void garantir(Context c) {
        synchronized (Armazem.TRAVA) {
            if (Armazem.texto(Armazem.abrir(c), "token") == null) return;
        }
        JobScheduler jobs = c.getSystemService(JobScheduler.class);
        if (jobs.getPendingJob(PERIODICO) != null) return;
        jobs.schedule(new JobInfo.Builder(PERIODICO, new ComponentName(c, SincroniaJob.class))
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setPeriodic(15 * Planejador.MINUTO)
                .setPersisted(true)
                .build());
    }

    static void agora(Context c) {
        JobInfo.Builder b = new JobInfo.Builder(AGORA, new ComponentName(c, SincroniaJob.class))
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY);
        if (Build.VERSION.SDK_INT >= 31) b.setExpedited(true);
        c.getSystemService(JobScheduler.class).schedule(b.build());
    }

    static void parar(Context c) {
        c.getSystemService(JobScheduler.class).cancelAll();
    }

    @Override
    public boolean onStartJob(final JobParameters p) {
        Sincronizador.FILA.execute(new Runnable() {
            @Override public void run() {
                boolean deuCerto = Sincronizador.executar(getApplicationContext());
                jobFinished(p, !deuCerto);
            }
        });
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters p) {
        return true;
    }
}
