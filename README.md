# Minhas Tarefas

Agenda de tarefas e reuniões, em webapp e APK Android, com tudo igual nos dois.

- Webapp: https://caiopereira-creator.github.io/agenda-tarefas/
- APK: https://caiopereira-creator.github.io/agenda-tarefas/minhas-tarefas.apk

## Como está dividido

| Pasta | O que tem |
| --- | --- |
| `web/` | As telas. São as mesmas no navegador e dentro do APK. `regras.js` decide datas, repetições e avisos; `dados.js` guarda e sincroniza; `app.js` desenha. |
| `android/` | O que só o celular faz: alarmes, tela de bloqueio, botões da notificação, resumo da manhã e sincronização com o app fechado. |
| `banco/` | Tabelas e funções no Supabase (projeto `feedback-semestral`, tudo começa com `tarefas_`). |
| `testes/` | Regras, banco, webapp e APK comparados, e o APK usado num Android emulado. |

## Regras

- **Pontual** não concluída passa sozinha para o dia seguinte, no mesmo horário, e conta "Adiada N vezes".
- **Cobrei** tira a tarefa de onde está e coloca no dia e horário do prazo, para cobrar de novo.
- **Dia** é uma lista só: com horário, sem horário e feitas. O botão Cobrei aparece nas tarefas com responsável, com prazo ou já cobradas; nas outras, fica dentro da ficha.
- **Anotar**: link de reunião colado no campo abre uma reunião; qualquer outro texto abre uma tarefa.
- **Semana** tem o filtro Só reuniões. Tocar no número do dia abre a lista dele.
- **Reunião** tem começo, fim, link ou local, e pode se repetir. Quem entra pelo botão não recebe o aviso seguinte.
- **Responsável** é escolhido na tarefa. A aba Responsáveis conta as tarefas em aberto de cada pessoa.
- **Recorrente** não feita fica registrada como não feita e não se acumula no dia seguinte.
- Reunião e tarefa com horário ou prazo avisam 15 e 5 minutos antes. Importância alta toca como despertador por 1 minuto; as outras só notificam.
- Se os dois aparelhos mudam a mesma tarefa, fica a mudança mais recente.

## Atualizar

- **Webapp:** cada mudança na branch `main` publica sozinha, e as páginas abertas se atualizam.
- **APK:**
  1. Aumente o número em `android/versao.txt`.
  2. A automação monta `minhas-tarefas-sem-assinatura.apk` e deixa na branch `resultado`.
  3. Assine com a chave do app (`tarefas.p12`, guardada com o dono do repositório, nunca aqui) e coloque em `web/minhas-tarefas.apk`. Com outra chave, o celular só aceita a versão nova depois de desinstalar a antiga.
- **Testar num Android emulado:** em Actions, "Montar e publicar", botão "Run workflow". As fotos também vão para a branch `resultado`.
