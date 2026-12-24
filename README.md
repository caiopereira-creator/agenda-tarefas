# Minhas Tarefas

Agenda de tarefas e reuniões, em webapp e APK Android, com tudo igual nos dois.

- Webapp: https://caiopereira-creator.github.io/agenda-tarefas/
- APK: https://caiopereira-creator.github.io/agenda-tarefas/minhas-tarefas.apk

## Como está dividido

| Pasta | O que tem |
| --- | --- |
| `web/` | As telas. São as mesmas no navegador e dentro do APK. `regras.js` decide datas, repetições e avisos; `dados.js` guarda e sincroniza; `app.js` desenha. |
| `android/` | O que só o celular faz: alarmes com som próprio, tela do alarme, botões da notificação, resumo da manhã e sincronização com o app fechado. |
| `banco/` | Tabelas e funções no Supabase (projeto `feedback-semestral`, tudo começa com `tarefas_`), e a função `tarefas-avisar`, que chama o celular quando algo muda. |
| `testes/` | Regras, banco, webapp e APK comparados, e o APK usado num Android emulado. |

## Regras

- **Pontual** não concluída passa sozinha para o dia seguinte, no mesmo horário, e conta "Adiada N vezes".
- **Cobrei** tira a tarefa de onde está e coloca no dia e horário do prazo, para cobrar de novo.
- **Dia** é uma lista só: com horário, sem horário e feitas. O botão Cobrei aparece nas tarefas com responsável, com prazo ou já cobradas; nas outras, fica dentro da ficha.
- **Anotar**: link de reunião colado no campo abre uma reunião; qualquer outro texto abre uma tarefa.
- **Semana** tem o filtro Só reuniões. Tocar no número do dia abre a lista dele.
- **Reunião** tem começo, fim, link ou local, e pode se repetir. Não tem importância: toda reunião toca o alarme, com o toque dela. Quem entra pelo botão não recebe o aviso seguinte.
- **Responsável** é escolhido na tarefa. A aba Responsáveis mostra primeiro quem está devendo: tarefa que passou do prazo ou, sem prazo, do dia e horário dela (da recorrente, só a de hoje). Cobrar conta mais uma cobrança e não zera o atraso; mudar o prazo na ficha ou passar para outra pessoa, sim.
- **Recorrente** não feita fica registrada como não feita e não se acumula no dia seguinte.
- **Sábado, domingo e feriado** nacional ou da Bahia não contam para o que é da Sirtec: a tarefa que ficou por fazer passa para o próximo dia útil, e o que se repete não acontece (a tarefa de todo mês passa para o próximo dia útil). O que é pessoal continua valendo.
- Sábado ou domingo escolhido de propósito, no dia da tarefa ou na lista de dias da semana, vale. Marcada num feriado, a tarefa e o prazo passam para o próximo dia útil; a reunião fica. Entra São João; Carnaval e Corpus Christi, não.
- **Tudo toca**: reunião, tarefa e prazo com horário, 15 minutos antes, 5 minutos antes e na hora. O que só tem o dia toca às 8 da manhã; a tarefa anotada para hoje depois das 8, na manhã seguinte, se ainda não estiver feita. Prazo sem horário numa tarefa com horário não toca à parte: o aviso dela diz que o prazo é hoje.
- **Toques**: reunião e tarefa importante tocam por 1 minuto, cada uma com o som escolhido em Ajustes, na lista de sons do celular. Sem escolha, a reunião usa o sino do app (`web/sons/`) e a tarefa importante, o som de alarme do celular. As outras tarefas fazem uma vez o som de notificação. Se chegam juntas, vale o som da reunião; depois, o da importante.
- O alarme sai no volume de alarme e abre a tela dele. Com o celular em uso, a tela só abre com "Sobrepor a outros apps" liberado; sem isso, fica o aviso no topo, tocando do mesmo jeito.
- No computador, com a página aberta, tocam os sons do app por 20 segundos, e a notificação de reunião ou tarefa importante fica na tela até alguém responder. Em Ajustes dá para deixar sem som ou desligar.
- O que muda no celular aparece no computador em até 3 segundos, sem atualizar a página: aberta e à vista, ela confere de 3 em 3 segundos; escondida, de minuto em minuto.
- O que muda no computador chega no celular em segundos, com o app fechado: a função `tarefas-avisar` chama o celular pelo serviço de avisos do Google, e pelo aviso não passa nenhuma tarefa. Sem ele, o celular busca a cada 15 minutos. Aviso que venceu no caminho toca assim que chega, até 10 minutos depois do horário.
- Xiaomi, Redmi e POCO têm travas próprias (tela de bloqueio, segundo plano e início automático). O app pede cada uma na tela Dia, e em Ajustes dá para testar o alarme.
- Se os dois aparelhos mudam a mesma tarefa, fica a mudança mais recente.

## Atualizar

- **Webapp:** cada mudança na branch `main` publica sozinha, e as páginas abertas se atualizam.
- **APK:**
  1. Aumente o número em `android/versao.txt`.
  2. A automação monta `minhas-tarefas-sem-assinatura.apk` e deixa na branch `resultado`.
  3. Assine com a chave do app (`tarefas.p12`, guardada com o dono do repositório, nunca aqui) e coloque em `web/minhas-tarefas.apk`. Com outra chave, o celular só aceita a versão nova depois de desinstalar a antiga.
- **Testar num Android emulado:** em Actions, "Montar e publicar", botão "Run workflow". Dá para escolher as versões do Android e testar só o chamado do celular. As fotos também vão para a branch `resultado`.
