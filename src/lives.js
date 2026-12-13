// Estado das lives de cada plataforma, montado dos eventos do Streamer.bot (espectadores, início e fim da transmissão), e a saúde da
// transmissão lida do OBS. Sem React nem DOM.

// Sem leitura do OBS, um aviso da plataforma mais velho que isso deixa de valer como "no ar" (a Kick e o YouTube nem sempre avisam o fim). Com o OBS no ar
// não há prazo: a plataforma pode passar muito tempo sem mandar um número novo de espectadores, quando o número não muda.
const IDADE_MAXIMA_MS = 15 * 60 * 1000;

// `quandoMs` é o último aviso de qualquer tipo; `numeroEmMs`, o do último número de espectadores; `desdeMs`, quando o dock recebeu o primeiro aviso de que a
// plataforma está no ar nesta live (a última reserva para o tempo dela).
const plataformaFora = () => ({ aoVivo: false, inicioMs: null, espectadores: null, quandoMs: 0, numeroEmMs: null, desdeMs: null });
export const estadoInicialDasLives = () => ({ twitch: plataformaFora(), kick: plataformaFora(), youtube: plataformaFora() });

// Aplica um evento 'espectadores' ou 'transmissao' (streamerbot.js) ao estado; qualquer outro devolve o mesmo estado.
export function aplicarEventoDeLive(estado, ev, agora = Date.now()) {
  const atual = estado[ev.plataforma];
  if (!atual) return estado;
  const desdeMs = atual.aoVivo && atual.desdeMs ? atual.desdeMs : agora;
  if (ev.tipo === 'espectadores') {
    // um aviso de espectadores quer dizer que a plataforma está no ar; o início só muda se o evento o trouxer
    return { ...estado, [ev.plataforma]: { ...atual, aoVivo: true, espectadores: ev.quantidade, quandoMs: agora, numeroEmMs: agora, desdeMs, inicioMs: ev.inicioMs ?? atual.inicioMs } };
  }
  if (ev.tipo === 'transmissao') {
    return ev.aoVivo
      ? { ...estado, [ev.plataforma]: { ...atual, aoVivo: true, inicioMs: ev.inicioMs ?? atual.inicioMs, quandoMs: agora, desdeMs } }
      : { ...estado, [ev.plataforma]: plataformaFora() };
  }
  return estado;
}

// A plataforma está no ar pelo que ela mesma avisou: o último aviso (espectadores ou início) é recente.
export const estaNoAr = (lv, agora = Date.now()) => lv.aoVivo && agora - lv.quandoMs <= IDADE_MAXIMA_MS;

// O que o OBS diz da transmissão: 'no-ar' (a principal ou algum destino do multistream), 'parada' ou 'desconhecida' (sem leitura do OBS). O OBS
// é quem sabe quando a live acabou: as plataformas nem sempre avisam (a Kick e o YouTube às vezes não, e cada uma no seu tempo), então uma leitura
// 'parada' vale mais que o último aviso delas.
export function estadoDoObs(saude) {
  if (!saude || !saude.conectado) return 'desconhecida';
  return saude.ativo || saude.principalAtiva ? 'no-ar' : 'parada';
}

// O início de uma saída do OBS, fixado na primeira leitura em que ela aparece no ar. O OBS calcula a duração pelos quadros enviados, então ela pode
// andar mais devagar que o relógio (quadros pulados) e oscilar de leitura para leitura; o início fixo não oscila. Recomeça quando a saída sai do ar ou
// quando a duração volta para trás (a saída recomeçou, ou o nome passou a apontar para outra saída do multistream). `ancora`: { inicioMs, duracaoMs } ou null.
export function ancorarInicio(ancora, ativa, duracaoMs, lidoEm, folgaMs = 5000) {
  if (!ativa) return null;
  if (!ancora || duracaoMs + folgaMs < ancora.duracaoMs) return { inicioMs: lidoEm - duracaoMs, duracaoMs };
  return { inicioMs: ancora.inicioMs, duracaoMs };
}

// Plataformas que saem pelos destinos do plugin de multistream (a Twitch é a transmissão principal do OBS).
const PLATAFORMAS_DE_DESTINO = ['kick', 'youtube'];

// Tempo e espectadores de cada plataforma habilitada: { plataformas: { id: { noAr, inicioMs, espectadores, numeroEmMs } }, total }. `numeroEmMs` é quando
// chegou o número de espectadores (null sem número): as plataformas atualizam o número com atraso, e o cartão mostra a idade dele.
// `obs` = { estado (estadoDoObs), inicioPrincipalMs, inicioDestinosMs, destinos (quantas saídas do multistream estão no ar) }.
// Plataforma fora do ar, ou sem número, conta 0 espectadores: toda plataforma habilitada aparece, sempre.
//
// O OBS manda no "no ar": parado, nada conta. A Twitch está no ar se a principal está. Kick e YouTube: se ela mesma avisou (e o início que informou não é
// de antes de o OBS começar, que seria de outra transmissão) ou, sem aviso, se sobram saídas do multistream para todas as que não avisaram. As saídas do
// plugin têm o mesmo nome e o OBS não diz qual é de qual plataforma: com uma saída só e uma plataforma no ar, o início daquela saída é o dela; com mais de
// uma, vale o início que a plataforma informou.
export function situacaoDasPlataformas({ lives, obs, habilitadas, agora = Date.now() }) {
  const fora = { noAr: false, inicioMs: null, espectadores: 0, numeroEmMs: null };
  const plataformas = {};
  if (obs.estado === 'parada') {
    for (const id of habilitadas) plataformas[id] = fora;
    return { plataformas, total: 0 };
  }
  const inicios = [obs.inicioPrincipalMs, obs.inicioDestinosMs].filter(Boolean);
  const inicioDoObsMs = inicios.length ? Math.min(...inicios) : null;
  const informado = id => inicioCoerente(lives[id].inicioMs, inicioDoObsMs, 60_000, agora);
  const avisou = id => {
    const lv = lives[id];
    if (!lv.aoVivo) return false;
    if (lv.inicioMs && !informado(id)) return false;
    return obs.estado === 'no-ar' || estaNoAr(lv, agora);
  };
  const espectadoresDe = id => lives[id].espectadores ?? 0;
  const numeroEmDe = id => (lives[id].espectadores === null ? null : lives[id].numeroEmMs || null);

  if (habilitadas.includes('twitch')) {
    const noAr = Boolean(obs.inicioPrincipalMs) || avisou('twitch');
    plataformas.twitch = noAr ? { noAr, inicioMs: obs.inicioPrincipalMs || informado('twitch') || lives.twitch.desdeMs, espectadores: espectadoresDe('twitch'), numeroEmMs: numeroEmDe('twitch') } : fora;
  }

  const destinos = PLATAFORMAS_DE_DESTINO.filter(id => habilitadas.includes(id));
  // Não cabem mais plataformas no ar do que saídas do OBS para elas (os destinos e, com a Twitch desabilitada, a principal): sobrando avisos, ficam as que
  // avisaram por último (a Kick e o YouTube nem sempre avisam o fim, então um aviso antigo pode ser de uma saída que já parou).
  const saidasParaDestinos = (obs.destinos || 0) + (!habilitadas.includes('twitch') && obs.inicioPrincipalMs ? 1 : 0);
  let avisaram = destinos.filter(avisou);
  if (obs.estado === 'no-ar' && avisaram.length > saidasParaDestinos) {
    avisaram = [...avisaram].sort((a, b) => lives[b].quandoMs - lives[a].quandoMs).slice(0, saidasParaDestinos);
  }
  const semAviso = destinos.filter(id => !avisaram.includes(id));
  const sobra = obs.estado === 'no-ar' ? Math.max(0, (obs.destinos || 0) - avisaram.length) : 0;
  const noAr = [...avisaram, ...(sobra > 0 && sobra >= semAviso.length ? semAviso : [])];
  const saidaPropria = noAr.length === 1 && obs.destinos === 1 && obs.inicioDestinosMs ? obs.inicioDestinosMs : null;
  for (const id of destinos) {
    plataformas[id] = noAr.includes(id)
      ? { noAr: true, inicioMs: saidaPropria || informado(id) || obs.inicioDestinosMs || obs.inicioPrincipalMs || lives[id].desdeMs, espectadores: espectadoresDe(id), numeroEmMs: numeroEmDe(id) }
      : fora;
  }
  const total = Object.values(plataformas).reduce((soma, p) => soma + p.espectadores, 0);
  return { plataformas, total };
}

// Idade do número de espectadores para o cartão: "agora" (menos de 1 min), "1 min", "12 min"; vazio sem número.
export function idadeDoNumero(numeroEmMs, agora = Date.now()) {
  if (!numeroEmMs) return '';
  const min = Math.floor(Math.max(0, agora - numeroEmMs) / 60_000);
  return min < 1 ? 'agora' : `${min} min`;
}

// "1:02:05" ou "05:09": tempo da live sem os zeros à esquerda das horas.
export function duracaoCurta(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const dois = n => String(n).padStart(2, '0');
  const h = Math.floor(s / 3600);
  return h > 0 ? `${h}:${dois(Math.floor((s % 3600) / 60))}:${dois(s % 60)}` : `${dois(Math.floor(s / 60))}:${dois(s % 60)}`;
}

// Quanto tempo a plataforma está no ar: pelo início que ela informou; sem ele, pelo tempo da transmissão do OBS (`desdeObsMs`, a duração
// que o OBS informa); sem nenhum dos dois, null.
export function tempoNoAr(lv, desdeObsMs, agora = Date.now()) {
  if (lv.inicioMs) return Math.max(0, agora - lv.inicioMs);
  return desdeObsMs ?? null;
}

// Saúde da transmissão a partir de duas amostras do OBS ({ bytes, quadros, perdidos, ms }): kbps de upload e % de quadros perdidos
// no intervalo. null enquanto só há uma amostra.
export function saudeDeAmostras(antes, depois) {
  if (!antes || !depois || depois.ms <= antes.ms) return null;
  const kbps = Math.max(0, ((depois.bytes - antes.bytes) * 8) / (depois.ms - antes.ms));
  const quadros = depois.quadros - antes.quadros;
  const perdidos = depois.perdidos - antes.perdidos;
  return { kbps: Math.round(kbps), perdaPct: quadros > 0 ? Math.max(0, (perdidos / quadros) * 100) : 0 };
}

// Quebra de quadros e travamentos a partir de duas leituras de GetStats do OBS ({ renderPulados, renderTotal, encoderPulados, encoderTotal }):
// % de quadros que a renderização do OBS deixou de desenhar (OBS travando) e % que o encoder pulou (encoder sobrecarregado) no intervalo.
export function qualidadeDeQuadros(antes, depois) {
  if (!antes || !depois) return null;
  const pct = (pulados, total) => (total > 0 ? Math.max(0, (pulados / total) * 100) : 0);
  return {
    renderPct: pct(depois.renderPulados - antes.renderPulados, depois.renderTotal - antes.renderTotal),
    encoderPct: pct(depois.encoderPulados - antes.encoderPulados, depois.encoderTotal - antes.encoderTotal),
  };
}

// O que mostrar na linha de qualidade, em ordem de gravidade: [{ nivel: 'atencao' | 'ruim', texto }]. Vazio = tudo certo.
// Entram a rede (congestionamento e reconexão), os quadros que o encoder pulou, a renderização do OBS e o tempo de renderização por quadro. Os
// textos são para quem não é técnico: dizem o que está acontecendo, sem nome de componente.
export function problemasDaTransmissao({ congestao, reconectando, renderPct, encoderPct, fps, msPorQuadro }) {
  const p = [];
  if (reconectando) {
    p.push({ nivel: 'ruim', texto: 'Reconectando com a plataforma…', curto: 'reconectando…', dica: 'A conexão com a plataforma caiu e o OBS está tentando voltar. Enquanto isso, quem assiste vê a live parada ou cortada.' });
  } else if (congestao >= 0.3) {
    p.push({ nivel: 'ruim', texto: 'A internet está ruim e a live pode estar falhando', curto: 'internet ruim', dica: 'O OBS não consegue enviar o vídeo na velocidade em que ele é gerado e está descartando quadros. Quem assiste vê travadas e pulos, mesmo que o seu PC esteja bem.' });
  } else if (congestao >= 0.05) {
    p.push({ nivel: 'atencao', texto: 'A internet está oscilando um pouco', curto: 'internet oscilando', dica: 'O envio está um pouco atrasado em relação ao vídeo. Pode aparecer algum engasgo para quem assiste, mas ainda não é grave.' });
  }
  if (encoderPct >= 3) {
    p.push({ nivel: 'ruim', texto: 'O PC não está dando conta de codificar o vídeo', curto: 'PC não codifica', dica: 'A placa de vídeo ou o processador não está conseguindo codificar todos os quadros, e eles estão sendo pulados. A live trava para quem assiste mesmo com internet boa.' });
  } else if (encoderPct >= 0.5) {
    p.push({ nivel: 'atencao', texto: 'O PC teve dificuldade de codificar o vídeo', curto: 'PC engasgou ao codificar', dica: 'Alguns quadros deixaram de ser codificados nos últimos segundos. Foi rápido, mas vale ficar de olho.' });
  }
  if (renderPct >= 3) {
    p.push({ nivel: 'ruim', texto: 'O OBS está travando: o PC está sobrecarregado', curto: 'OBS travando', dica: 'O OBS não consegue desenhar todos os quadros (jogo pesado, capturas demais, placa de vídeo no limite). O vídeo da live e da gravação fica travando.' });
  } else if (renderPct >= 0.5) {
    p.push({ nivel: 'atencao', texto: 'O OBS deu uma engasgada', curto: 'OBS engasgou', dica: 'O OBS pulou alguns quadros nos últimos segundos: uma travadinha rápida no vídeo, como quando o jogo pesa por um instante.' });
  }
  if (fps && msPorQuadro && msPorQuadro > (1000 / fps) * 0.9) {
    p.push({ nivel: 'atencao', texto: 'O OBS está no limite para desenhar cada quadro', curto: 'OBS no limite', dica: 'Cada quadro está levando quase todo o tempo que o OBS tem para desenhá-lo. Qualquer pico a mais vai causar quadros pulados.' });
  }
  return p.sort((a, b) => (a.nivel === b.nivel ? 0 : a.nivel === 'ruim' ? -1 : 1));
}

// O início que a plataforma informou, se ele faz sentido: nenhuma plataforma começa antes de o OBS começar a transmitir (a principal ou os destinos do multistream),
// nem depois de agora. O YouTube às vezes informa um início de minutos antes (o de outra transmissão, ou de quando a transmissão foi criada). Fora disso (com uma
// folga para relógios diferentes) não vale: devolve null e o tempo segue o do OBS.
export function inicioCoerente(informadoMs, inicioDoObsMs, folgaMs = 60_000, agora = Date.now()) {
  if (!informadoMs) return null;
  if (informadoMs > agora + folgaMs) return null;
  if (!inicioDoObsMs) return informadoMs;
  return informadoMs >= inicioDoObsMs - folgaMs ? informadoMs : null;
}
