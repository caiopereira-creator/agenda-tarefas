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
- **Reunião** tem começo, fim, link ou local, e pode se repetir. Quem entra pelo botão não recebe o aviso seguinte.
- **Responsável** é escolhido na tarefa. A aba Responsáveis conta as tarefas em aberto de cada pessoa.
- **Recorrente** não feita fica registrada como não feita e não se acumula no dia seguinte.
- Reunião e tarefa com horário ou prazo avisam 15 e 5 minutos antes. Importância alta toca como despertador por 1 minuto; as outras só notificam.
- Se os dois aparelhos mudam a mesma tarefa, fica a mudança mais recente.

## Atualizar o APK

1. Aumente o número em `android/versao.txt`.
2. A automação do GitHub monta `minhas-tarefas-sem-assinatura.apk`.
3. Assine com a chave do app e coloque em `web/minhas-tarefas.apk`. A chave está no cofre (Vault) do projeto Supabase, com o nome `tarefas_apk_chave`. Sem ela, o celular só aceita a versão nova depois de desinstalar a antiga.
