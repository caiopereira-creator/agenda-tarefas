// Função tarefas-avisar: depois de uma mudança, chama os outros aparelhos da conta para buscarem já.
// Quem pede prova quem é com o token da sessão do app; por isso a verificação de JWT do Supabase fica desligada.
import { chamar, novaChave } from './chamar.mjs';

const SEGREDO = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'apikey, content-type', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' };
const responder = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

async function banco(funcao: string, argumentos: unknown = {}) {
  const r = await fetch(`${Deno.env.get('SUPABASE_URL')}/rest/v1/rpc/${funcao}`, {
    method: 'POST', headers: { apikey: SEGREDO, Authorization: `Bearer ${SEGREDO}`, 'Content-Type': 'application/json' }, body: JSON.stringify(argumentos),
  });
  if (!r.ok) throw new Error(`${funcao}: ${r.status} ${await r.text()}`);
  return r.status === 204 ? null : r.json();
}

async function chave() { // criada no primeiro uso; a parte privada não sai do banco
  const guardada = await banco('tarefas_chave_do_aviso');
  if (guardada) return guardada;
  const nova = await novaChave();
  return banco('tarefas_chave_do_aviso', { p_publica: nova.publica, p_privada: nova.privada });
}

Deno.serve(async (pedido: Request) => {
  if (pedido.method === 'OPTIONS') return new Response(null, { headers: CORS });
  try {
    if (pedido.method === 'GET') return responder({ publica: (await chave()).publica });
    const { token, urgente } = await pedido.json().catch(() => ({}));
    const enderecos: string[] = await banco('tarefas_quem_avisar', { p_token: String(token ?? '') });
    if (!enderecos.length) return responder({ avisados: [] });
    const assinatura = await chave();
    const avisados = await Promise.all(enderecos.map(async (endereco) => {
      const { status, texto } = await chamar(endereco, assinatura, urgente === true);
      if (status === 404 || status === 410) await banco('tarefas_aviso_morto', { p_endereco: endereco });
      if (status !== 201) console.warn('O Google recusou o aviso', status, texto.slice(0, 300));
      return status;
    }));
    return responder({ avisados });
  } catch (erro) {
    console.error(erro);
    return responder({ erro: 'servidor' }, 500);
  }
});
