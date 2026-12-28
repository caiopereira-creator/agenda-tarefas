package io.github.caiopereira_creator.tarefas;

import android.app.AppOpsManager;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.Process;

/**
 * Celulares Xiaomi, Redmi e POCO têm travas próprias: sem elas liberadas, o app não abre tela com o celular
 * bloqueado nem toca depois de fechado. O Android não tem como perguntar por elas; os números são da Xiaomi.
 */
final class Xiaomi {
    private static final int INICIO_AUTOMATICO = 10008;
    private static final int ATALHOS = 10017;
    private static final int NO_BLOQUEIO = 10020;
    private static final int EM_SEGUNDO_PLANO = 10021;

    private Xiaomi() {}

    static boolean eh() {
        return "xiaomi".equalsIgnoreCase(Build.MANUFACTURER);
    }

    /** "Mostrar na tela de bloqueio" e "Exibir janelas pop-up em segundo plano", que ficam na mesma tela. */
    static boolean abreTela(Context c) {
        return !eh() || liberado(c, NO_BLOQUEIO) && liberado(c, EM_SEGUNDO_PLANO);
    }

    static boolean inicioAutomatico(Context c) {
        return !eh() || liberado(c, INICIO_AUTOMATICO);
    }

    /** "Atalhos da tela inicial": sem ela, o pedido do atalho Anotar não faz nada. */
    static boolean poeAtalho(Context c) {
        return !eh() || liberado(c, ATALHOS);
    }

    private static boolean liberado(Context c, int qual) {
        try {
            Object r = AppOpsManager.class.getMethod("checkOpNoThrow", int.class, int.class, String.class)
                    .invoke(c.getSystemService(AppOpsManager.class), qual, Process.myUid(), c.getPackageName());
            return Integer.valueOf(AppOpsManager.MODE_ALLOWED).equals(r);
        } catch (ReflectiveOperationException | RuntimeException erro) {
            return false; // sem resposta: pede para conferir, e o botão "Já liberei" resolve
        }
    }

    static Intent outrasPermissoes(Context c) {
        return new Intent("miui.intent.action.APP_PERM_EDITOR")
                .putExtra("extra_package_uid", Process.myUid()).putExtra("extra_pkgname", c.getPackageName());
    }

    static Intent telaDeInicio() {
        return new Intent("miui.intent.action.OP_AUTO_START").addCategory(Intent.CATEGORY_DEFAULT);
    }
}
