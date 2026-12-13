// "Verificar configuração" (Configurações): monta a lista de ✓, ! e ✕ do que está ligado, cada linha com o que fazer. Só funções puras: quem junta os fatos (a lista de
// ações, o OBS, a versão do código das ações) é o verificar.js. nivel: 0 = ok, 1 = aviso, 2 = erro.

import { plataformasHabilitadas } from './plataformas.js';
import { linksDoDock } from './links.js';

const NOME_DA_PLATAFORMA = { twitch: 'Twitch', kick: 'Kick', youtube: 'YouTube' };
const AJUDA_DA_ACAO = 'Crie a ação com esse nome exato (o dock compara letra por letra) e cole o código, se ela tiver: docs/INSTRUCOES.md, seção 3.';

// As ações que cada coisa ligada precisa: [nome, nível se faltar, para quê]. Os recursos só da Twitch não contam com a Twitch desabilitada nas configurações.
export function acoesNecessarias({ config, ativas }) {
  const lista = [];
  const comTwitch = plataformasHabilitadas(config.plataformas).includes('twitch');
  for (const p of ['twitch', 'kick', 'youtube']) if (ativas[p]) lista.push([`Painel: ${NOME_DA_PLATAFORMA[p]}`, 2, `título e categoria ${p === 'youtube' ? 'no' : 'na'} ${NOME_DA_PLATAFORMA[p]}`]);
  lista.push(['Painel: Chat', 2, 'enviar e moderar o chat']);
  lista.push(['Painel: Tags', 1, 'tags da Twitch e a leitura do título e da categoria atuais']);
  lista.push(['Painel: Momentos', 1, 'marcação de momentos']);
  if (config.anuncio.ligado && comTwitch) lista.push(['Painel: Anuncio', 2, 'o botão Adiar 5 min do aviso de anúncio']);
  // Responder e ver o perfil funcionam sem ela (a resposta sai com @nome e o cartão mostra o que o chat entrega); com ela a resposta é ligada à mensagem e o perfil traz a conta da Twitch.
  // O Silenciar vozes dentro do overlay só existe por ela (versão 5); na fonte própria do OBS ele fala direto com o OBS.
  const usaVozes = comTwitch && Boolean(config.vozes && config.vozes.ligado && (config.vozes.onde || 'overlay') === 'overlay');
  const porTwitch = comTwitch && (config.modosDoChat.ligado || config.clipe.ligado || config.chat.resgates || usaVozes);
  // Os links das redes abrem no navegador do PC por ela; sem ela eles só são copiados, então a falta é um aviso.
  const usaLinks = Boolean(config.links && config.links.ligado && linksDoDock(config.links.itens).length > 0);
  const usaControles = porTwitch || usaLinks;
  if (porTwitch) lista.push(['Painel: Controles', 2, `modos do chat, clipe, a fila de resgates${usaVozes ? ', o Silenciar vozes' : ''}${usaLinks ? ', e abrir os links das redes' : ''}`]);
  else if (usaLinks) lista.push(['Painel: Controles', 1, 'abrir os links das redes no navegador do PC']);
  return { lista, usaControles, usaLinks, usaVozes, usaResgates: comTwitch && Boolean(config.chat.resgates) };
}

// f = { streamerbot: { conectado, recusa }, nomes (ou null), ativas, conectadas, config, controles: { achou, versao } | null, youtube: { achou, versao } | null,
// obs: { ok, versao, erro, micOk, micErro } | null }
export function montarVerificacao(f) {
  const linhas = [];
  const ponha = (id, nivel, texto, ajuda = '') => linhas.push({ id, nivel, texto, ajuda });

  if (f.streamerbot.recusa) ponha('streamerbot', 2, `O Streamer.bot recusou a conexão (${f.streamerbot.recusa})`, 'Confira a senha em Configurações > Streamer.bot.');
  else if (!f.streamerbot.conectado) ponha('streamerbot', 2, 'O Streamer.bot está desconectado', 'Abra o Streamer.bot, ligue o WebSocket Server (Servers/Clients) e confira o endereço e a senha em Configurações > Streamer.bot.');
  else ponha('streamerbot', 0, 'Streamer.bot conectado');

  if (f.streamerbot.conectado && !f.streamerbot.recusa) {
    for (const p of ['twitch', 'kick', 'youtube']) {
      if (f.ativas[p] && !f.conectadas.includes(p)) ponha(`plataforma-${p}`, 1, `${NOME_DA_PLATAFORMA[p]}: ligada no alto, mas sem conexão no Streamer.bot`, `Conecte a conta da ${NOME_DA_PLATAFORMA[p]} em Platforms, no Streamer.bot (ou desligue a ${NOME_DA_PLATAFORMA[p]} no alto do dock).`);
    }
    if (!f.nomes) {
      ponha('acoes', 1, 'Ainda não li a lista de ações do Streamer.bot', 'Espere alguns segundos e verifique de novo.');
    } else {
      const { lista, usaControles, usaLinks, usaVozes, usaResgates } = acoesNecessarias(f);
      const faltam = lista.filter(([nome]) => !f.nomes.includes(nome));
      for (const [nome, nivel, paraQue] of faltam) ponha(`acao-${nome}`, nivel, `Falta a ação “${nome}” (${paraQue})`, AJUDA_DA_ACAO);
      if (faltam.length === 0) ponha('acoes', 0, `As ${lista.length} ações que você usa existem`);
      if (usaControles && f.nomes.includes('Painel: Controles') && f.controles) {
        if (!f.controles.achou) ponha('controles', 1, 'A ação Painel: Controles não respondeu', 'Confira se o código compilou (Save and Compile) e se a ação tem a sub-ação Execute C# Code com o conteúdo de Painel-Controles.cs. Se o log do Streamer.bot mostra “error CS0012”, o código está na versão 2, que não compila: cole de novo o conteúdo atual do arquivo.');
        else if (f.controles.versao < 3) ponha('controles', 2, 'O código da ação Painel: Controles está antigo', 'Cole de novo o conteúdo de Painel-Controles.cs na ação (a versão 3 corrige o clipe, que impedia o código de compilar, e traz o modo escudo).');
        else if (usaResgates && f.controles.versao < 6) ponha('controles', 1, 'O código da ação Painel: Controles não sabe quais recompensas o dock pode resolver', 'Cole de novo o conteúdo de Painel-Controles.cs na ação (a versão 6 esconde Cumprir e Reembolsar das recompensas criadas fora do Streamer.bot, que a Twitch não deixa resolver por aqui).');
        else if (usaVozes && f.controles.versao < 5) ponha('controles', 2, 'O código da ação Painel: Controles não silencia as vozes no overlay', 'Cole de novo o conteúdo de Painel-Controles.cs na ação (a versão 5 traz o Silenciar vozes dentro do overlay).');
        else if (usaLinks && f.controles.versao < 4) ponha('controles', 1, 'O código da ação Painel: Controles não abre os links no navegador do PC', 'Cole de novo o conteúdo de Painel-Controles.cs na ação (a versão 4 abre os links das redes no navegador do computador; sem ela o link é só copiado).');
        else ponha('controles', 0, 'O código de Painel: Controles está na versão certa');
      }
      if (f.nomes.includes('Painel: YouTube') && f.youtube && plataformasHabilitadas(f.config.plataformas).includes('youtube')) {
        const precisaDaVersao2 = f.config.youtubeInfo.ligado;
        if (!f.youtube.achou) ponha('youtube', 1, 'A ação Painel: YouTube não respondeu', 'Confira se o código compilou e é o de Painel-YouTube.cs.');
        else if (f.youtube.versao < 2 && precisaDaVersao2) ponha('youtube', 2, 'O código da ação Painel: YouTube está antigo (tags e descrição precisam da versão 3)', 'Cole de novo o conteúdo de Painel-YouTube.cs na ação.');
        else if (f.youtube.versao < 6) ponha('youtube', 1, 'O código da ação Painel: YouTube está antigo (a versão 6 não mexe numa live que já terminou e tenta trocar a categoria também pelo método que manda título, descrição e categoria juntos)', 'Cole de novo o conteúdo de Painel-YouTube.cs na ação e confira que ela NÃO tem a sub-ação antiga YouTube > Set Title (só a de código).');
        else ponha('youtube', 0, 'O código de Painel: YouTube está na versão certa');
      }
    }
  }

  if (f.obs) {
    if (f.obs.ok) ponha('obs', 0, `OBS conectado${f.obs.versao ? ` (versão ${f.obs.versao})` : ''}`);
    else ponha('obs', 2, `O OBS não respondeu (${f.obs.erro || 'sem motivo'})`, 'No OBS, ligue o servidor WebSocket (Ferramentas > Configurações do servidor WebSocket) e confira o endereço e a senha em Configurações > OBS.');
    if (f.config.mic.ligado) {
      if (!f.config.mic.entrada.trim()) ponha('mic', 1, 'O mudo do microfone está ligado, mas falta escolher a entrada', 'Em Configurações > Mudo do microfone, use Listar as entradas do OBS e escolha o seu microfone.');
      else if (f.obs.ok && f.obs.micOk) ponha('mic', 0, `Microfone “${f.config.mic.entrada.trim()}” encontrado no OBS`);
      else if (f.obs.ok) ponha('mic', 2, `Não achei a entrada “${f.config.mic.entrada.trim()}” no OBS`, 'Escolha o microfone de novo em Configurações > Mudo do microfone (Listar as entradas do OBS): o nome precisa ser igual ao do OBS.');
    }
  }
  if (linhas.every(l => l.nivel === 0)) linhas.push({ id: 'tudo', nivel: 0, texto: 'Tudo certo com o que está ligado.', ajuda: '' });
  return linhas;
}
