# Minhas Tarefas

Agenda de tarefas e reuniões, em webapp e APK Android, com as mesmas regras nos dois. Só a tela Desempenho fica apenas no webapp.

- Webapp: https://caiopereira-creator.github.io/agenda-tarefas/
- APK: https://caiopereira-creator.github.io/agenda-tarefas/minhas-tarefas.apk

## Como está dividido

| Pasta | O que tem |
| --- | --- |
| `web/` | As telas. São as mesmas no navegador e dentro do APK. `regras.js` decide datas, repetições, avisos, paradas e o que a frase quer dizer; `dados.js` guarda e sincroniza; `app.js` desenha; `desempenho.js` faz as contas da tela Desempenho. |
| `android/` | O que só o celular faz: alarmes com som próprio, tela do alarme, responder por cima do bloqueio, atalho Anotar, resumo da manhã e sincronização com o app fechado. |
| `banco/` | Tabelas e funções no Supabase (projeto `feedback-semestral`, tudo começa com `tarefas_`), e a função `tarefas-avisar`, que chama o celular quando algo muda. |
| `testes/` | Regras, banco, webapp e APK comparados, e o APK usado num Android emulado. |

## Regras

- **Pontual** não concluída passa sozinha para o dia seguinte, no mesmo horário, e conta "Adiada N vezes".
- **Anotar em uma frase**: a tarefa é salva na hora e aparece o que o app entendeu, com Editar e Desfazer. Ele entende responsável já cadastrado, dia (hoje, amanhã, sexta, 28/12), horário (14h, 14:30) e "importante"; "até sexta" é prazo. O que não entende fica no nome. Sem dia, é para hoje ou, se o horário já passou ou hoje não conta, para o próximo dia útil. Link de reunião abre uma reunião.
- **Atalho Anotar**: na tela inicial do celular, abre direto no campo, com o teclado.
- **Dia** é uma lista só, por horário ou por responsável. O botão Cobrar agora aparece nas tarefas com responsável, com prazo ou já cobradas; nas outras, fica dentro da ficha.
- **Cobrar agora** pede uma de duas respostas: Concluído ou Novo prazo, com dia e, se quiser, horário. Fechar não responde nada. Cada prazo depois do primeiro conta como "prazo a mais".
- **Concluídas** mostra as pontuais dos últimos 45 dias, as mais recentes primeiro, com o responsável e quantos prazos a mais cada uma teve.
- **Semana** tem o filtro Só reuniões. Tocar no número do dia abre a lista dele.
- **Reunião** tem começo, fim, link ou local, e pode se repetir. Não tem importância: toda reunião toca o alarme, com o toque dela. Quem entra pelo botão não recebe o aviso seguinte.
- **Responsável** é escolhido na tarefa. A aba Responsáveis mostra primeiro quem está devendo: tarefa que passou do prazo ou, sem prazo, do dia e horário dela (da recorrente, só a de hoje). O novo prazo não zera o atraso; mudar o prazo na ficha ou passar para outra pessoa, sim.
- **Recorrente** não feita fica registrada como não feita e não se acumula no dia seguinte.
- **Sábado, domingo e feriado** nacional ou da Bahia não contam para o que é da Sirtec: a tarefa que ficou por fazer passa para o próximo dia útil, e o que se repete não acontece (a tarefa de todo mês passa para o próximo dia útil). O que é pessoal continua valendo.
- Sábado ou domingo escolhido de propósito, no dia da tarefa ou na lista de dias da semana, vale. Marcada num feriado, a tarefa e o prazo passam para o próximo dia útil; a reunião fica. Entra São João; Carnaval e Corpus Christi, não.
- **Tocam sozinhas** a reunião e a tarefa de importância alta com horário, dela ou do prazo: 15 minutos antes, 5 minutos antes e na hora.
- **Paradas** das 8h, 13h e 17h, para todo o resto. Cada uma toca uma vez, só se houver tarefa pendente, e mostra até 5, uma por vez: primeiro as que têm horário antes da próxima parada, depois por importância. A importante que tocou e ficou sem resposta entra na seguinte.
- Cada tarefa da parada pede uma resposta: Fiz (ou Cobrar agora, se tem responsável), Mudar o dia ou Não vou fazer, que elimina a tarefa e dá para desfazer. Na que se repete, Não vou fazer vale só para aquele dia. Ainda não, fechar ou arrastar o aviso deixam para a próxima parada. O que se responde em um aparelho some do outro.
- **Volta sem acúmulo**: depois de 3 dias úteis sem uso em nenhum aparelho, as atrasadas não tocam nem entram nas paradas. No lugar delas vem um aviso às 8h dos dias úteis, chamando para escolher até 3 para hoje. O que não for escolhido fica em Guardadas, para trazer para hoje, revisar ou eliminar. Reunião e tarefa importante do próprio dia continuam tocando.
- **Uso** é tocar, digitar ou responder a um aviso. Página aberta sem ninguém mexer e aviso arrastado não contam.
- **Toques**: reunião e tarefa importante tocam por 1 minuto, cada uma com o som escolhido em Ajustes, na lista de sons do celular. Sem escolha, a reunião usa o sino do app (`web/sons/`) e a tarefa importante, o som de alarme do celular. A parada faz uma vez o som de notificação. Se chegam juntas, vale o som da reunião; depois, o da importante.
- **Desempenho**, só no webapp, dentro de Responsáveis: concluídas, no prazo, adiadas, prazos a mais e tempo até concluir, por período, categoria e pessoa, com a tabela para copiar no Excel. Adiada é a tarefa que passou do prazo sem ficar pronta ou ganhou outro prazo; sem prazo, a que foi para outro dia. "Você" é o que está sem responsável.
- O alarme sai no volume de alarme e abre a tela dele. Com o celular em uso, a tela só abre com "Sobrepor a outros apps" liberado; sem isso, fica o aviso no topo, tocando do mesmo jeito.
- No computador, com a página aberta, tocam os sons do app por 20 segundos, e a notificação de reunião ou tarefa importante fica na tela até alguém responder. Em Ajustes dá para deixar sem som ou desligar.
- O que muda no celular aparece no computador em até 3 segundos, sem atualizar a página: aberta e à vista, ela confere de 3 em 3 segundos; escondida, de minuto em minuto.
- O que muda no computador chega no celular em segundos, com o app fechado: a função `tarefas-avisar` chama o celular pelo serviço de avisos do Google, e pelo aviso não passa nenhuma tarefa. Se a internet do celular falhar bem nessa hora, ele tenta de novo sozinho; sem o aviso, busca a cada 15 minutos. Aviso que venceu no caminho toca assim que chega, até 10 minutos depois do horário.
- Xiaomi, Redmi e POCO têm travas próprias (tela de bloqueio, segundo plano e início automático). O app pede cada uma na tela Dia, e em Ajustes dá para testar o alarme.
- Se os dois aparelhos mudam a mesma tarefa, fica a mudança mais recente.

## O que fica guardado

Cada registro é `{ id, dados, em }`, e `dados.k` diz o que ele é: `tarefa`, `reuniao`, `pessoa`, `feita` (uma vez do que se repete), `uso` e `parada`. O banco não olha dentro de `dados`, e o APK ignora o que não conhece: dá para publicar o webapp antes do APK.

| Campo | O que diz |
| --- | --- |
| `prazosAMais`, `prazosEm` | Quantos prazos depois do primeiro, e o dia em que cada um foi dado. |
| `cobrancas`, `contadas` | A conta do botão Cobrei, do APK até a versão 5. O que ele somar depois de `contadas` também vira prazo a mais. |
| `devendoDesde` | O primeiro dia que passou sem a tarefa ficar pronta. O novo prazo não apaga. |
| `adiada`, `mudouEm` | Quantas vezes foi para outro dia até a última mudança de dia, e quando ela foi feita. |
| `guardada` | Quando foi para Guardadas. |
| `pulada`, na `feita` | Foi "Não vou fazer", e não feita. |
| `dia`, `volta`, no `uso` | O último dia de uso, e se a pessoa ainda precisa escolher o que fica para hoje. |
| `dia`, `hora`, `vistas`, na `parada` | O que já foi respondido na última parada. |

## Atualizar

- **Webapp:** cada mudança na branch `main` publica sozinha, e as páginas abertas se atualizam.
- **APK:**
  1. Aumente o número em `android/versao.txt`.
  2. A automação monta `minhas-tarefas-sem-assinatura.apk` e deixa na branch `resultado`.
  3. Assine com a chave do app (`tarefas.p12`, guardada com o dono do repositório, nunca aqui) e coloque em `web/minhas-tarefas.apk`. Com outra chave, o celular só aceita a versão nova depois de desinstalar a antiga.
- **Testar no computador:** `node --test testes/*.test.js` confere as regras e as contas do Desempenho; `testes/comparar.sh` confere se o webapp e o APK avisam nos mesmos instantes e mostram as mesmas tarefas em cada parada.
- **Testar num Android emulado:** em Actions, "Montar e publicar", botão "Run workflow". Dá para escolher as versões do Android e a parte do teste (tudo, só o chamado do celular ou só os toques). As fotos também vão para a branch `resultado`. Numa branch que não seja a `main`, monta e testa sem publicar.
