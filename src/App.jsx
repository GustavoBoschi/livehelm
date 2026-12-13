// LiveHelm: título e categoria, tags da Twitch, marcação de momentos, enquetes e previsões e chat com moderação dentro do OBS, como dock de navegador (Docks >
// Custom Browser Docks, endereço file:///.../livehelm.html). Cada plataforma ativa no alto vale para atualizar a live e para
// enviar mensagens; o d20 ao lado delas liga ou desliga todas de uma vez (brilha quando todas estão ligadas), e a bolinha azul
// abre a lista de painéis para mostrar ou esconder cada um. A bolinha de estado abre as configurações (tema, conexões e
// marcação de momentos). A conexão com o Streamer.bot é a de streamerbot.js (endereço e senha das configurações ou de config.js;
// ?streamerbot= e ?sbsenha= na URL valem no lugar).
import { useEffect, useMemo, useRef, useState } from 'react';
import { assinarStreamerbot } from './streamerbot.js';
import { PLATAFORMAS, plataformasHabilitadas } from './plataformas.js';
import { carregarAcoes, enviarRecompensasDeVoz, informarEstadoDoObs, lerConectadas, notificarAtualizacao, youtubeComecou, NOME_DA_PLATAFORMA, PLATAFORMAS_DO_DOCK } from './acoes.js';
import { ler, gravar } from './armazenamento.js';
import { D20Ambar, IconePlataforma } from './Icones.jsx';
import LivePanel from './LivePanel.jsx';
import Tags from './Tags.jsx';
import ChatPanel from './ChatPanel.jsx';
import Interacoes from './Interacoes.jsx';
import Momentos from './Momentos.jsx';
import Configuracoes from './Configuracoes.jsx';
import AvisoAnuncio from './AvisoAnuncio.jsx';
import PainelMultistream from './PainelMultistream.jsx';
import Predefinicoes from './Predefinicoes.jsx';
import ModosDoChat from './ModosDoChat.jsx';
import BotaoMic from './BotaoMic.jsx';
import LinksDoDock, { BotaoLinks } from './Links.jsx';
import SaudeDoObs from './SaudeDoObs.jsx';
import TempoDeLive from './TempoDeLive.jsx';
import { useSaudeDoObs } from './useSaudeDoObs.js';
import { useVozesDoOverlay } from './useVozesDoOverlay.js';
import { nomesDasRecompensas } from './vozes.js';
import { lerConfig } from './configuracoes.js';
import { linksDoDock } from './links.js';
import { estadoInicialDasLives, aplicarEventoDeLive, estadoDoObs, idadeDoNumero, situacaoDasPlataformas } from './lives.js';

const ATUALIZACAO_MS = 15000; // de quanto em quanto tempo relê as ações e as plataformas conectadas
const PAINEIS = [
  { id: 'predefinicoes', nome: 'Predefinições', dica: 'Predefinições de live: título, categoria e tags num clique' },
  { id: 'live', nome: 'Live', dica: 'Título e categoria' },
  { id: 'tags', nome: 'Tags e descrição', dica: 'Tags (#) da Twitch e, se ligado nas configurações, tags e descrição do YouTube' },
  { id: 'momentos', nome: 'Momentos', dica: 'Marcação de momentos da live' },
  { id: 'modos', nome: 'Modos do chat', dica: 'Só emotes, modo lento, só seguidores e só inscritos (Twitch)' },
  { id: 'inter', nome: 'Enquetes e previsões', dica: 'Enquetes e previsões da Twitch' },
  { id: 'chat', nome: 'Chat', dica: 'Chat e moderação' },
  { id: 'saude', nome: 'Saúde do OBS', dica: 'fps, CPU e rede do OBS e o estado da live' },
  { id: 'multistream', nome: 'Painel de Multistream', dica: 'fps, CPU e rede do OBS e os botões Iniciar e Parar lives' },
];

export default function App() {
  const [conectado, setConectado] = useState(false);
  const [recusa, setRecusa] = useState(null);       // motivo, se o Streamer.bot recusou a conexão
  const [conectadas, setConectadas] = useState([]); // plataformas conectadas no Streamer.bot
  const [nomesDeAcoes, setNomesDeAcoes] = useState(null); // null = ainda não carregou
  const [ativas, setAtivas] = useState(() => ({ twitch: true, kick: true, youtube: true, ...ler('ativas', {}) }));
  const config = lerConfig(); // relida a cada desenho: ao voltar das configurações já vale o que foi mudado
  // Plataforma desabilitada nas configurações some do dock inteiro; para os painéis ela conta como desligada no alto.
  const habilitadas = plataformasHabilitadas(config.plataformas);
  const ativasDoDock = Object.fromEntries(PLATAFORMAS_DO_DOCK.map(id => [id, Boolean(ativas[id]) && habilitadas.includes(id)]));
  const comTwitch = habilitadas.includes('twitch');
  const micAtivo = config.mic.ligado && Boolean(config.mic.entrada.trim());
  // Vozes de TTS: dentro do overlay o estado do Silenciar vozes vem do Streamer.bot; numa fonte própria, da leitura do OBS (que liga também por ela).
  const vozesLigadas = comTwitch && config.vozes.ligado;
  const vozesNoOverlay = vozesLigadas && (config.vozes.onde || 'overlay') === 'overlay';
  const fonteDasVozes = vozesLigadas && !vozesNoOverlay ? config.vozes.fonte.trim() : '';
  const saude = useSaudeDoObs(config.saude.ligada || config.multistream.ligado || micAtivo || Boolean(fonteDasVozes), config.obs.url, config.obs.senha, micAtivo ? config.mic.entrada.trim() : '', micAtivo && config.mic.avisoNoMudo, fonteDasVozes); // a leitura do OBS vale pra linha de saúde, pros botões e pro tempo
  const obsConectado = Boolean(saude && saude.conectado);
  const mudoNoOverlay = useVozesDoOverlay(vozesNoOverlay, conectado);
  // O overlay só trata como voz as recompensas marcadas aqui: a lista vai ao Streamer.bot (que a guarda e avisa o overlay) ao conectar e a cada mudança.
  const recompensasDeVoz = vozesNoOverlay ? (Array.isArray(config.vozes.recompensas) ? config.vozes.recompensas : String(config.vozes.recompensas || '').split(',')).map(t => String(t).trim()).filter(Boolean) : null;
  const chaveDasRecompensas = recompensasDeVoz ? nomesDasRecompensas(recompensasDeVoz).join('\n') : '';
  useEffect(() => {
    if (!conectado || !recompensasDeVoz) return undefined;
    const t = setTimeout(() => { enviarRecompensasDeVoz(recompensasDeVoz); }, 2000);
    return () => clearTimeout(t);
  }, [conectado, vozesNoOverlay, chaveDasRecompensas]);
  const estadoDasVozes = useMemo(() => (vozesNoOverlay
    ? { ligado: true, onde: 'overlay', fonte: '', conectado, mudo: conectado ? mudoNoOverlay : null, erro: '' }
    : { ligado: vozesLigadas, onde: 'fonte', fonte: fonteDasVozes, conectado: obsConectado, mudo: obsConectado ? saude.vozesMudo ?? null : null, erro: obsConectado ? saude.vozesErro || '' : '' }),
    [vozesLigadas, vozesNoOverlay, conectado, mudoNoOverlay, fonteDasVozes, obsConectado, saude && saude.vozesMudo, saude && saude.vozesErro]);
  const [lives, setLives] = useState(estadoInicialDasLives); // espectadores e início da live de cada plataforma (lives.js)
  const [agora, setAgora] = useState(Date.now());
  const estadoObsAnterior = useRef(null);

  useEffect(() => assinarStreamerbot(ev => {
    if (ev.tipo === 'conexao') {
      setConectado(ev.aberta);
      if (ev.aberta) setRecusa(null);
      else { setConectadas([]); setNomesDeAcoes(null); }
    } else if (ev.tipo === 'recusada') {
      setRecusa(ev.erro);
    } else if (ev.tipo === 'atualizacao') {
      notificarAtualizacao(ev);
    } else if (ev.tipo === 'espectadores' || ev.tipo === 'transmissao') {
      setLives(estado => aplicarEventoDeLive(estado, ev));
      if (ev.tipo === 'transmissao' && ev.plataforma === 'youtube' && ev.aoVivo) youtubeComecou(); // aplica o título que ficou esperando a live
    }
  }), []);

  // sem leitura do OBS, a plataforma que parou de avisar deixa de contar como no ar (lives.js)
  useEffect(() => {
    const t = setInterval(() => setAgora(Date.now()), 15000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (!conectado) return undefined;
    let vivo = true;
    const atualizar = async () => {
      const [nomes, quem] = await Promise.all([carregarAcoes(), lerConectadas()]);
      if (!vivo) return;
      if (nomes) setNomesDeAcoes(nomes);
      setConectadas(quem);
    };
    atualizar();
    const intervalo = setInterval(atualizar, ATUALIZACAO_MS);
    return () => { vivo = false; clearInterval(intervalo); };
  }, [conectado]);

  // Quando o OBS começa ou para de transmitir, o estado das plataformas recomeça do zero: assim um início de live antigo não aparece na próxima.
  const obsAgora = estadoDoObs(saude);
  // Com o OBS parado, o título do YouTube espera a próxima live (acoes.js); quando o OBS volta ao ar, o que ficou guardado é aplicado (o YouTube nem sempre avisa
  // que a transmissão começou, então a volta do OBS também conta; a espera dá tempo de o Streamer.bot começar a monitorar a transmissão nova).
  const obsInformado = useRef('desconhecida');
  useEffect(() => {
    informarEstadoDoObs(obsAgora);
    if (obsInformado.current === 'parada' && obsAgora === 'no-ar') youtubeComecou(20000, 15000);
    obsInformado.current = obsAgora;
  }, [obsAgora]);
  useEffect(() => {
    if (obsAgora === 'desconhecida') return;
    if (estadoObsAnterior.current !== null && estadoObsAnterior.current !== obsAgora) setLives(estadoInicialDasLives());
    estadoObsAnterior.current = obsAgora;
  }, [obsAgora]);

  const [menuPaineis, setMenuPaineis] = useState(false);
  const [paineis, setPaineis] = useState(() => ({ predefinicoes: true, live: true, tags: true, momentos: true, modos: true, inter: false, chat: true, saude: true, multistream: true, ...ler('paineis', {}) }));
  const [configAberta, setConfigAberta] = useState(false);
  const [linksAberto, setLinksAberto] = useState(false);

  function alternarPainel(id) {
    const novos = { ...paineis, [id]: !paineis[id] };
    setPaineis(novos);
    gravar('paineis', novos);
  }
  // O d20 é a chave global das plataformas habilitadas: com todas ligadas desliga todas, senão liga todas.
  function alternarTodas() {
    const todas = habilitadas.every(id => ativas[id]);
    const novas = { ...ativas, ...Object.fromEntries(habilitadas.map(id => [id, !todas])) };
    setAtivas(novas);
    gravar('ativas', novas);
  }
  const todasAtivas = habilitadas.every(id => ativas[id]);

  useEffect(() => {
    if (!menuPaineis) return undefined;
    const fecha = () => setMenuPaineis(false);
    const tecla = e => { if (e.key === 'Escape') fecha(); };
    window.addEventListener('click', fecha);
    window.addEventListener('keydown', tecla);
    return () => { window.removeEventListener('click', fecha); window.removeEventListener('keydown', tecla); };
  }, [menuPaineis]);

  function alternar(id) {
    const novas = { ...ativas, [id]: !ativas[id] };
    setAtivas(novas);
    gravar('ativas', novas);
  }

  // Bolinha de estado: verde = Streamer.bot e todas as plataformas ativas conectados; amarelo = falta alguma plataforma ativa;
  // vermelho = sem Streamer.bot (ou ele recusou a conexão).
  const ativasLista = habilitadas.filter(id => ativas[id]);
  const faltando = ativasLista.filter(id => !conectadas.includes(id));
  const estado = !conectado || recusa ? 'vermelho' : faltando.length > 0 ? 'amarelo' : 'verde';
  const dicaDoEstado = !conectado || recusa
    ? `Streamer.bot ${recusa ? `recusou a conexão (${recusa})` : 'desconectado'}`
    : faltando.length > 0 ? `Streamer.bot conectado · sem conexão: ${faltando.map(id => NOME_DA_PLATAFORMA[id]).join(', ')}` : 'Streamer.bot e plataformas conectados';

  // Tempo e espectadores de cada plataforma (lives.js): o OBS manda no "no ar" e, com ele no ar, os inícios das saídas dele valem mais que os que as
  // plataformas informam. Toda plataforma habilitada aparece na contagem, com 0 quando não está no ar ou ainda não mandou o número.
  const obsLigado = Boolean(saude && saude.conectado);
  const situacao = situacaoDasPlataformas({
    lives,
    obs: {
      estado: estadoDoObs(saude),
      inicioPrincipalMs: obsLigado ? saude.inicioPrincipalMs || null : null,
      inicioDestinosMs: obsLigado ? saude.inicioDestinosMs || null : null,
      destinos: obsLigado ? saude.qtdDestinos || 0 : 0,
    },
    habilitadas,
    agora,
  });

  // O painel Tags é das tags da Twitch e, se ligado, das tags e da descrição do YouTube: sem nenhuma das duas plataformas ele não tem o que mostrar.
  const temPainelDeTags = comTwitch || (habilitadas.includes('youtube') && config.youtubeInfo.ligado);

  const aviso = recusa
    ? `O Streamer.bot recusou a conexão (${recusa}). Confira a senha nas configurações (bolinha de estado).`
    : !conectado ? 'Streamer.bot desconectado: abra-o e ligue o WebSocket Server.' : null;

  return (
    <div id="dock">
      <header className={`barra${micAtivo || config.links.ligado ? ' barra-com-mic' : ''}`}>
        <button type="button" id="plataformas-todas" className={`global${todasAtivas ? ' global-ligado' : ''}`} aria-pressed={todasAtivas}
                title={todasAtivas ? 'Desativar todas as plataformas' : 'Ativar todas as plataformas'} onClick={alternarTodas}>
          <D20Ambar aceso={todasAtivas} largura={19} />
        </button>
        <div className="plataformas" role="group" aria-label="Plataformas ativas">
          {habilitadas.map(id => {
            const ligada = conectadas.includes(id);
            const tempo = situacao.plataformas[id];
            return (
              <button key={id} type="button" id={`plataforma-${id}`} className={`plataforma${ativas[id] ? ' plataforma-ativa' : ''}`} aria-pressed={!!ativas[id]}
                      style={{ '--cor-plataforma': PLATAFORMAS[id].cor }}
                      title={`${NOME_DA_PLATAFORMA[id]} · ${ligada ? 'conectada' : 'sem conexão'} · ${ativas[id] ? 'ativa: vale para atualizar a live e enviar mensagens' : 'desligada'}`}
                      onClick={() => alternar(id)}>
                <IconePlataforma id={id} tamanho={12} />
                <TempoDeLive inicioMs={tempo.inicioMs} noAr={tempo.noAr} />
                <span className={`ponto${ligada ? ' ponto-ligado' : ''}`} />
              </button>
            );
          })}
        </div>
        <span className="espectadores" id="espectadores-total" tabIndex={0}>
          👁 {situacao.total}
          <span className="espectadores-detalhe" id="espectadores-detalhe">
            {habilitadas.map(id => {
              const idade = idadeDoNumero(situacao.plataformas[id].numeroEmMs, agora);
              return (
                <span key={id} className="espectadores-linha" id={`espectadores-${id}`} style={{ '--cor-plataforma': PLATAFORMAS[id].cor }}>
                  <IconePlataforma id={id} tamanho={14} /><span className="espectadores-numero">{situacao.plataformas[id].espectadores}</span>
                  {idade && <span className="espectadores-idade" title="Quando a plataforma mandou este número (cada uma atualiza no próprio ritmo, com atraso)">{idade}</span>}
                </span>
              );
            })}
          </span>
        </span>
        {micAtivo && <BotaoMic saude={saude} obs={config.obs} entrada={config.mic.entrada.trim()} />}
        {config.links.ligado && <BotaoLinks aberto={linksAberto} aoAlternar={() => { setMenuPaineis(false); setLinksAberto(a => !a); }} />}
        <button type="button" id="paineis-botao" className="bolinha-paineis" aria-expanded={menuPaineis} title="Painéis: mostrar ou esconder" aria-label="Painéis"
                onClick={e => { e.stopPropagation(); setMenuPaineis(a => !a); }} />
        <button type="button" className={`estado estado-${estado}`} id="estado-conexao" title={`${dicaDoEstado} · clique para abrir as configurações`} aria-label="Configurações"
                aria-pressed={configAberta} onClick={() => { setMenuPaineis(false); setConfigAberta(a => !a); }} />
        {menuPaineis && (
          <div className="menu-paineis" id="menu-paineis" role="menu" onClick={e => e.stopPropagation()}>
            {PAINEIS.filter(p => (p.id !== 'multistream' || config.multistream.ligado) && (p.id !== 'saude' || config.saude.ligada)
              && (p.id !== 'predefinicoes' || config.presets.ligado) && (p.id !== 'modos' || (config.modosDoChat.ligado && comTwitch))
              && (p.id !== 'inter' || comTwitch) && (p.id !== 'tags' || temPainelDeTags)).map(p => (
              <label key={p.id} className="painel-opcao" title={p.dica}>
                <input type="checkbox" id={`painel-chave-${p.id}`} checked={!!paineis[p.id]} onChange={() => alternarPainel(p.id)} />
                {p.nome}
              </label>
            ))}
          </div>
        )}
      </header>
      {config.saude.ligada && paineis.saude && <SaudeDoObs saude={saude} />}
      {config.links.ligado && linksAberto && <LinksDoDock links={linksDoDock(config.links.itens)} aoFechar={() => setLinksAberto(false)} />}
      {aviso && <p className="aviso aviso-faixa" id="aviso-conexao">{aviso}</p>}
      {comTwitch && <AvisoAnuncio nomesDeAcoes={nomesDeAcoes} />}
      {configAberta && <Configuracoes conectado={conectado} recusa={recusa} ativas={ativasDoDock} onVoltar={() => setConfigAberta(false)} />}
      {/* Os painéis ficam montados, só escondidos, com as configurações abertas: desmontados, eles perdiam o rascunho (o título digitado era trocado pelo
          do canal na volta) e a enquete ou previsão aberta. `display: contents` deixa a caixa de fora sem efeito no layout. */}
      <div className="paineis-do-dock" style={{ display: configAberta ? 'none' : 'contents' }}>
          {config.presets.ligado && paineis.predefinicoes && <Predefinicoes ativas={ativasDoDock} habilitadas={habilitadas} conectado={conectado} nomesDeAcoes={nomesDeAcoes} />}
          {paineis.live && <LivePanel ativas={ativasDoDock} conectado={conectado} nomesDeAcoes={nomesDeAcoes} />}
          {temPainelDeTags && paineis.tags && <Tags ativas={ativasDoDock} habilitadas={habilitadas} conectado={conectado} nomesDeAcoes={nomesDeAcoes} />}
          {paineis.momentos && <Momentos conectado={conectado} nomesDeAcoes={nomesDeAcoes} ativas={ativasDoDock} comTwitch={comTwitch} />}
          {config.modosDoChat.ligado && comTwitch && paineis.modos && <ModosDoChat ativas={ativasDoDock} conectado={conectado} nomesDeAcoes={nomesDeAcoes} />}
          {comTwitch && paineis.inter && <Interacoes ativas={ativasDoDock} conectado={conectado} />}
      </div>
      {paineis.chat && <ChatPanel ativas={ativasDoDock} habilitadas={habilitadas} conectado={conectado} oculto={configAberta} vozes={estadoDasVozes} obs={config.obs} />}
      {!configAberta && config.multistream.ligado && paineis.multistream && <PainelMultistream saude={saude} obs={config.obs} />}
    </div>
  );
}
