// Imita as funções de banco/tarefas.sql na memória, para testar o APK sem tocar no banco de verdade.
import fs from 'node:fs';
import http from 'node:http';
import { chamar } from '../banco/tarefas-avisar/chamar.mjs';

// Só serve para chamar o Android emulado: quem recebe os avisos de verdade tem outra chave, que não sai do banco.
const CHAVE = JSON.parse(fs.readFileSync(new URL('./chave-de-teste.json', import.meta.url)));
const enderecos = new Map(); // sessão → endereço

const conta = { usuario: null, senha: null };
const sessoes = new Set();
const registros = new Map();
let ordem = 0;
let token = 0;
const abrir = () => { const t = `t${++token}`; sessoes.add(t); return { token: t, usuario: conta.usuario }; };

const FUNCOES = {
  tarefas_situacao: () => ({ tem_conta: !!conta.usuario }),
  tarefas_criar_acesso: ({ p_usuario, p_senha }) => {
    if (conta.usuario) return { erro: 'ja_existe' };
    Object.assign(conta, { usuario: p_usuario.toLowerCase(), senha: p_senha });
    return abrir();
  },
  tarefas_entrar: ({ p_usuario, p_senha }) => (p_usuario.toLowerCase() === conta.usuario && p_senha === conta.senha ? abrir() : { erro: 'acesso_negado' }),
  tarefas_sair: ({ p_token }) => { sessoes.delete(p_token); enderecos.delete(p_token); return { ok: true }; },
  tarefas_avisar_em: ({ p_token, p_endereco }) => { if (!sessoes.has(p_token)) return { erro: 'sessao_invalida' }; enderecos.set(p_token, p_endereco); return { ok: true }; },
  matar_endereco: ({ p_token }) => ({ ok: enderecos.delete(p_token) }), // como quando o Google diz que ele não existe mais
  'tarefas-avisar': async ({ token, urgente }) => ({ avisados: await Promise.all([...enderecos].filter(([s]) => s !== token).map(([, endereco]) => chamar(endereco, CHAVE, urgente))) }),
  tarefas_sincronizar: ({ p_token, p_cursor, p_mudancas }) => {
    if (!sessoes.has(p_token)) return { erro: 'sessao_invalida' };
    for (const m of p_mudancas) {
      const atual = registros.get(m.id);
      if (!atual || m.em > atual.em) registros.set(m.id, { ...m, ordem: ++ordem });
    }
    return { cursor: ordem, aviso: enderecos.has(p_token), registros: [...registros.values()].filter((r) => r.ordem > p_cursor).map(({ id, dados, em }) => ({ id, dados, em })) };
  },
};

http.createServer(async (pedido, resposta) => {
  let corpo = '';
  for await (const parte of pedido) corpo += parte;
  const f = FUNCOES[pedido.url.split('/').pop()];
  resposta.writeHead(f ? 200 : 404, { 'Content-Type': 'application/json' });
  resposta.end(f ? JSON.stringify(await f(JSON.parse(corpo || '{}'))) : '');
}).listen(8787, '0.0.0.0', () => console.log('banco falso na porta 8787'));
