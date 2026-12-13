import { test } from 'node:test';
import assert from 'node:assert/strict';
import { estadoInicialDasLives, aplicarEventoDeLive, situacaoDasPlataformas, ancorarInicio, idadeDoNumero, duracaoCurta, tempoNoAr, saudeDeAmostras, estaNoAr, problemasDaTransmissao, inicioCoerente } from '../src/lives.js';
import { plataformasHabilitadas } from '../src/plataformas.js';
import { converterEventoStreamerbot } from '../src/streamerbot.js';

const agora = 1_000_000_000_000;

const TODAS = ['twitch', 'kick', 'youtube'];
const obsNoAr = (extra = {}) => ({ estado: 'no-ar', inicioPrincipalMs: agora - 600_000, inicioDestinosMs: null, destinos: 0, ...extra });
const aplicar = (eventos, quando = agora) => eventos.reduce((e, ev) => aplicarEventoDeLive(e, ev, quando), estadoInicialDasLives());

test('espectadores: toda plataforma habilitada aparece, com 0 quando não está no ar ou não mandou o número, e o total soma', () => {
  const lives = aplicar([{ tipo: 'espectadores', plataforma: 'twitch', quantidade: 12, inicioMs: null }]);
  const r = situacaoDasPlataformas({ lives, obs: obsNoAr(), habilitadas: TODAS, agora });
  assert.deepEqual(Object.keys(r.plataformas), TODAS);
  assert.equal(r.plataformas.twitch.espectadores, 12);
  assert.equal(r.plataformas.kick.espectadores, 0);
  assert.equal(r.plataformas.youtube.espectadores, 0);
  assert.equal(r.total, 12);
  const semNumero = situacaoDasPlataformas({ lives: estadoInicialDasLives(), obs: obsNoAr(), habilitadas: TODAS, agora });
  assert.equal(semNumero.plataformas.twitch.noAr, true, 'a principal do OBS no ar basta para a Twitch');
  assert.equal(semNumero.plataformas.twitch.espectadores, 0);
  assert.equal(semNumero.total, 0);
});

test('espectadores: com o OBS no ar o número não vence, mesmo sem aviso novo há muito tempo', () => {
  const lives = aplicar([{ tipo: 'espectadores', plataforma: 'kick', quantidade: 3, inicioMs: null }], agora - 40 * 60_000);
  const r = situacaoDasPlataformas({ lives, obs: obsNoAr({ destinos: 1, inicioDestinosMs: agora - 600_000 }), habilitadas: TODAS, agora });
  assert.equal(r.plataformas.kick.espectadores, 3);
  const semObs = situacaoDasPlataformas({ lives, obs: { estado: 'desconhecida', destinos: 0 }, habilitadas: TODAS, agora });
  assert.equal(semObs.plataformas.kick.noAr, false, 'sem leitura do OBS o aviso velho deixa de valer');
  assert.equal(semObs.plataformas.kick.espectadores, 0);
});

test('OBS parado: nenhuma plataforma no ar, tudo 0', () => {
  const lives = aplicar([{ tipo: 'espectadores', plataforma: 'youtube', quantidade: 9, inicioMs: null }]);
  const r = situacaoDasPlataformas({ lives, obs: { estado: 'parada', destinos: 0 }, habilitadas: TODAS, agora });
  assert.deepEqual(r.plataformas.youtube, { noAr: false, inicioMs: null, espectadores: 0, numeroEmMs: null });
  assert.equal(r.total, 0);
});

test('plataforma desabilitada não aparece nem conta', () => {
  const lives = aplicar([{ tipo: 'espectadores', plataforma: 'youtube', quantidade: 9, inicioMs: null }, { tipo: 'espectadores', plataforma: 'twitch', quantidade: 2, inicioMs: null }]);
  const r = situacaoDasPlataformas({ lives, obs: obsNoAr({ destinos: 1, inicioDestinosMs: agora - 600_000 }), habilitadas: ['twitch', 'kick'], agora });
  assert.deepEqual(Object.keys(r.plataformas), ['twitch', 'kick']);
  assert.equal(r.total, 2);
});

test('tempo: uma saída do multistream e só a Kick habilitada entre os destinos: a Kick fica no ar com o início da saída, mesmo sem aviso', () => {
  const destinos = agora - 500_000;
  const r = situacaoDasPlataformas({ lives: estadoInicialDasLives(), obs: obsNoAr({ destinos: 1, inicioDestinosMs: destinos }), habilitadas: ['twitch', 'kick'], agora });
  assert.deepEqual(r.plataformas.kick, { noAr: true, inicioMs: destinos, espectadores: 0, numeroEmMs: null });
});

test('tempo: uma saída do multistream, a Kick avisou e o YouTube não: o YouTube fica fora do ar e a Kick leva o início da saída', () => {
  const destinos = agora - 500_000;
  const lives = aplicar([{ tipo: 'transmissao', plataforma: 'kick', aoVivo: true, inicioMs: destinos + 4000 }]);
  const r = situacaoDasPlataformas({ lives, obs: obsNoAr({ destinos: 1, inicioDestinosMs: destinos }), habilitadas: TODAS, agora });
  assert.equal(r.plataformas.youtube.noAr, false, 'o YouTube não pega o tempo da saída da Kick');
  assert.equal(r.plataformas.youtube.inicioMs, null);
  assert.equal(r.plataformas.kick.inicioMs, destinos, 'a saída do OBS vale mais que o início informado');
});

test('tempo: uma saída e nenhuma das duas avisou: não dá para saber de quem é, nenhuma conta', () => {
  const r = situacaoDasPlataformas({ lives: estadoInicialDasLives(), obs: obsNoAr({ destinos: 1, inicioDestinosMs: agora - 500_000 }), habilitadas: TODAS, agora });
  assert.equal(r.plataformas.kick.noAr, false);
  assert.equal(r.plataformas.youtube.noAr, false);
});

test('tempo: duas saídas, cada plataforma com o início que informou (o YouTube aberto depois)', () => {
  const principal = agora - 900_000;
  const youtube = agora - 300_000;
  const lives = aplicar([
    { tipo: 'transmissao', plataforma: 'kick', aoVivo: true, inicioMs: principal + 3000 },
    { tipo: 'espectadores', plataforma: 'youtube', quantidade: 4, inicioMs: youtube },
  ]);
  const r = situacaoDasPlataformas({ lives, obs: obsNoAr({ inicioPrincipalMs: principal, destinos: 2, inicioDestinosMs: youtube - 2000 }), habilitadas: TODAS, agora });
  assert.equal(r.plataformas.kick.inicioMs, principal + 3000);
  assert.equal(r.plataformas.youtube.inicioMs, youtube);
  assert.equal(r.plataformas.twitch.inicioMs, principal);
  assert.equal(r.total, 4);
});

test('tempo: o YouTube com início de antes do OBS (estatísticas de outra transmissão) não conta como no ar', () => {
  const lives = aplicar([
    { tipo: 'transmissao', plataforma: 'kick', aoVivo: true, inicioMs: null },
    { tipo: 'espectadores', plataforma: 'youtube', quantidade: 0, inicioMs: agora - 3 * 3600_000 },
  ]);
  const r = situacaoDasPlataformas({ lives, obs: obsNoAr({ destinos: 1, inicioDestinosMs: agora - 600_000 }), habilitadas: TODAS, agora });
  assert.equal(r.plataformas.youtube.noAr, false);
  assert.equal(r.plataformas.kick.noAr, true);
});

test('o início de uma saída do OBS fica fixo enquanto ela está no ar, e recomeça quando ela sai do ar ou a duração volta', () => {
  let a = ancorarInicio(null, true, 60_000, agora);
  assert.equal(a.inicioMs, agora - 60_000);
  a = ancorarInicio(a, true, 62_500, agora + 3000); // a duração andou um pouco menos que o relógio
  assert.equal(a.inicioMs, agora - 60_000);
  a = ancorarInicio(a, true, 1000, agora + 6000); // recomeçou
  assert.equal(a.inicioMs, agora + 5000);
  assert.equal(ancorarInicio(a, false, 0, agora + 9000), null);
});

test('plataformas habilitadas: o que não foi desmarcado vale, e nunca a lista vazia', () => {
  assert.deepEqual(plataformasHabilitadas(undefined), TODAS);
  assert.deepEqual(plataformasHabilitadas({ twitch: true, kick: true, youtube: false }), ['twitch', 'kick']);
  assert.deepEqual(plataformasHabilitadas({ kick: false }), ['twitch', 'youtube']);
  assert.deepEqual(plataformasHabilitadas({ twitch: false, kick: false, youtube: false }), TODAS);
});

test('início e fim da live: StreamOnline guarda o início, StreamOffline zera a plataforma', () => {
  let e = estadoInicialDasLives();
  e = aplicarEventoDeLive(e, { tipo: 'transmissao', plataforma: 'twitch', aoVivo: true, inicioMs: agora - 90_000 }, agora);
  assert.equal(estaNoAr(e.twitch, agora), true);
  assert.equal(tempoNoAr(e.twitch, null, agora), 90_000);
  e = aplicarEventoDeLive(e, { tipo: 'espectadores', plataforma: 'twitch', quantidade: 7, inicioMs: null }, agora);
  assert.equal(e.twitch.inicioMs, agora - 90_000); // o aviso de espectadores sem início não apaga o início
  e = aplicarEventoDeLive(e, { tipo: 'transmissao', plataforma: 'twitch', aoVivo: false, inicioMs: null }, agora);
  assert.equal(estaNoAr(e.twitch, agora), false);
  assert.equal(e.twitch.espectadores, null);
});

test('sem o início da plataforma o tempo vem do OBS; sem nenhum dos dois é nulo', () => {
  const lv = { aoVivo: true, inicioMs: null, espectadores: 1, quandoMs: agora };
  assert.equal(tempoNoAr(lv, 5000, agora), 5000);
  assert.equal(tempoNoAr(lv, null, agora), null);
});

test('duracaoCurta: minutos:segundos até uma hora e h:mm:ss depois', () => {
  assert.equal(duracaoCurta(65_000), '01:05');
  assert.equal(duracaoCurta(3_725_000), '1:02:05');
  assert.equal(duracaoCurta(-5), '00:00');
});

test('saudeDeAmostras: kbps pelo intervalo e % de quadros perdidos', () => {
  const a = { bytes: 0, quadros: 0, perdidos: 0, ms: 0 };
  const b = { bytes: 1_250_000, quadros: 300, perdidos: 3, ms: 5000 };
  assert.deepEqual(saudeDeAmostras(a, b), { kbps: 2000, perdaPct: 1 });
  assert.equal(saudeDeAmostras(null, b), null);
  assert.equal(saudeDeAmostras(b, b), null);
});

const evento = (source, type, data) => converterEventoStreamerbot({ event: { source, type }, data });

test('eventos do Streamer.bot viram espectadores e início/fim de live', () => {
  assert.deepEqual(evento('Kick', 'ViewerCountUpdate', { viewerCount: 8 }), { tipo: 'espectadores', plataforma: 'kick', quantidade: 8, inicioMs: null });
  assert.equal(evento('Twitch', 'ViewerCountUpdate', { viewerCount: 0 }).quantidade, 0);
  assert.equal(evento('Twitch', 'ViewerCountUpdate', {}), null);
  const yt = evento('YouTube', 'StatisticsUpdated', { concurrentViewers: 4, broadcast: { actualStartTime: '2026-10-17T01:00:00Z' } });
  assert.equal(yt.quantidade, 4);
  assert.equal(yt.inicioMs, Date.parse('2026-10-17T01:00:00Z'));
  const on = evento('Twitch', 'StreamOnline', { startedAt: '2026-10-17T02:30:00Z' });
  assert.deepEqual(on, { tipo: 'transmissao', plataforma: 'twitch', aoVivo: true, inicioMs: Date.parse('2026-10-17T02:30:00Z') });
  assert.equal(evento('Kick', 'StreamOnline', {}).inicioMs, null);
  assert.equal(evento('Twitch', 'StreamOffline', {}).aoVivo, false);
  assert.equal(evento('YouTube', 'BroadcastEnded', { broadcast: {} }).aoVivo, false);
});

test('avisos de qualidade em português simples, do mais grave ao mais leve, e vazio quando está tudo certo', () => {
  const calmo = { congestao: 0, reconectando: false, renderPct: 0, encoderPct: 0, fps: 60, msPorQuadro: 4 };
  assert.deepEqual(problemasDaTransmissao(calmo), []);
  const p = problemasDaTransmissao({ ...calmo, congestao: 0.1, renderPct: 5, encoderPct: 1 });
  assert.deepEqual(p.map(x => x.texto), [
    'O OBS está travando: o PC está sobrecarregado',
    'A internet está oscilando um pouco',
    'O PC teve dificuldade de codificar o vídeo',
  ]);
  assert.equal(problemasDaTransmissao({ ...calmo, reconectando: true })[0].texto, 'Reconectando com a plataforma…');
  assert.equal(problemasDaTransmissao({ ...calmo, congestao: 0.5 })[0].texto, 'A internet está ruim e a live pode estar falhando');
});

import { estadoDoObs } from '../src/lives.js';

test('estadoDoObs: no ar pela principal ou por um destino, parada quando nada transmite, desconhecida sem leitura', () => {
  assert.equal(estadoDoObs(null), 'desconhecida');
  assert.equal(estadoDoObs({ conectado: false }), 'desconhecida');
  assert.equal(estadoDoObs({ conectado: true, ativo: false, principalAtiva: false }), 'parada');
  assert.equal(estadoDoObs({ conectado: true, ativo: false, principalAtiva: true }), 'no-ar');
  assert.equal(estadoDoObs({ conectado: true, ativo: true, principalAtiva: false }), 'no-ar');
});

test('todo problema da transmissão tem um texto curto, que cabe ao lado do Live On sem quebrar a linha da saúde', () => {
  const calmo = { congestao: 0, reconectando: false, renderPct: 0, encoderPct: 0, fps: 60, msPorQuadro: 5 };
  const casos = [
    { ...calmo, reconectando: true }, { ...calmo, congestao: 0.5 }, { ...calmo, congestao: 0.1 },
    { ...calmo, encoderPct: 5 }, { ...calmo, encoderPct: 1 }, { ...calmo, renderPct: 5 }, { ...calmo, renderPct: 1 }, { ...calmo, msPorQuadro: 16 },
  ];
  for (const c of casos) {
    const [p] = problemasDaTransmissao(c);
    assert.ok(p, JSON.stringify(c));
    assert.ok(p.curto && p.curto.length <= 26 && p.curto.length < p.texto.length, `${p.texto} -> ${p.curto}`);
  }
});

test('o YouTube com 0 pessoas (a API omite concurrentViewers) conta como 0 e continua na contagem', () => {
  assert.equal(evento('YouTube', 'StatisticsUpdated', { broadcast: { actualStartTime: '2026-10-17T01:00:00Z' } }).quantidade, 0);
  const agora = Date.now();
  const e = aplicarEventoDeLive(estadoInicialDasLives(), { tipo: 'espectadores', plataforma: 'youtube', quantidade: 0, inicioMs: null }, agora);
  const r = situacaoDasPlataformas({ lives: e, obs: { estado: 'desconhecida', destinos: 0 }, habilitadas: ['youtube'], agora });
  assert.deepEqual(r.plataformas.youtube, { noAr: true, inicioMs: agora, espectadores: 0, numeroEmMs: agora });
});

test('o início informado pela plataforma não vale se for antes de o OBS começar (com 1 min de folga)', () => {
  const obs = 1_000_000_000;
  assert.equal(inicioCoerente(obs - 5 * 60_000, obs), null, 'o YouTube 5 min antes do OBS: ignora');
  assert.equal(inicioCoerente(obs - 30_000, obs), obs - 30_000, 'dentro da folga: vale');
  assert.equal(inicioCoerente(obs + 90_000, obs), obs + 90_000, 'depois do OBS (multistream atrasado): vale');
  assert.equal(inicioCoerente(obs - 5 * 60_000, null), obs - 5 * 60_000, 'sem leitura do OBS: vale o informado');
  assert.equal(inicioCoerente(null, obs), null);
  assert.equal(inicioCoerente(obs + 3 * 3600_000, obs, 60_000, obs + 60_000), null, 'no futuro (fuso errado): ignora');
});

test('estatísticas do YouTube de uma transmissão que já terminou não contam', () => {
  assert.equal(evento('YouTube', 'StatisticsUpdated', { concurrentViewers: 3, broadcast: { status: 'complete' } }), null);
  assert.equal(evento('YouTube', 'StatisticsUpdated', { broadcast: { actualStartTime: '2026-10-17T01:00:00Z', actualEndTime: '2026-10-17T03:00:00Z' } }), null);
  assert.equal(evento('YouTube', 'StatisticsUpdated', { concurrentViewers: 3, broadcast: { status: 'live' } }).quantidade, 3);
});

test('data vazia do Streamer.bot (0001-01-01, o DateTime vazio do .NET) não vale como início nem como fim', () => {
  const vazia = '0001-01-01T00:00:00';
  const yt = evento('YouTube', 'StatisticsUpdated', { concurrentViewers: 7, broadcast: { status: 'live', actualStartTime: '2026-12-10T22:00:00Z', actualEndTime: vazia } });
  assert.ok(yt, 'live em andamento com fim vazio continua valendo');
  assert.equal(yt.quantidade, 7);
  assert.equal(yt.inicioMs, Date.parse('2026-12-10T22:00:00Z'));
  assert.equal(evento('YouTube', 'StatisticsUpdated', { concurrentViewers: 2, broadcast: { actualStartTime: vazia, actualEndTime: vazia } }).inicioMs, null);
  assert.equal(evento('Twitch', 'StreamOnline', { startedAt: vazia }).inicioMs, null);
});

test('estatísticas do YouTube só contam com a transmissão no ar (agendada ou terminada não)', () => {
  assert.equal(evento('YouTube', 'StatisticsUpdated', { concurrentViewers: 0, broadcast: { status: 'ready' } }), null);
  assert.equal(evento('YouTube', 'StatisticsUpdated', { concurrentViewers: 0, broadcast: { status: 'upcoming' } }), null);
  assert.equal(evento('YouTube', 'StatisticsUpdated', { concurrentViewers: 4, broadcast: { status: 'Live' } }).quantidade, 4);
  assert.equal(evento('YouTube', 'StatisticsUpdated', { concurrentViewers: 4, broadcast: null }).quantidade, 4, 'sem a transmissão no evento, vale');
});

test('evento de teste do Streamer.bot (isTest) não mexe em espectadores nem no início da live', () => {
  assert.equal(evento('Twitch', 'ViewerCountUpdate', { viewerCount: 886, isTest: true }), null);
  assert.equal(evento('YouTube', 'StatisticsUpdated', { concurrentViewers: 234, isTest: true }), null);
  assert.equal(evento('Twitch', 'StreamOnline', { isTest: true }), null);
  assert.equal(evento('Twitch', 'ViewerCountUpdate', { viewerCount: 5, isTest: false }).quantidade, 5);
});

test('idade do número de espectadores: quando ele chegou, para saber se está velho', () => {
  const lives = aplicar([{ tipo: 'espectadores', plataforma: 'twitch', quantidade: 9, inicioMs: null }], agora - 150_000);
  const r = situacaoDasPlataformas({ lives, obs: obsNoAr(), habilitadas: TODAS, agora });
  assert.equal(r.plataformas.twitch.numeroEmMs, agora - 150_000);
  assert.equal(r.plataformas.kick.numeroEmMs, null);
  assert.equal(idadeDoNumero(agora - 150_000, agora), '2 min');
  assert.equal(idadeDoNumero(agora - 20_000, agora), 'agora');
  assert.equal(idadeDoNumero(null, agora), '');
});

test('um aviso de início repetido não faz um número velho de espectadores parecer novo', () => {
  let e = aplicarEventoDeLive(estadoInicialDasLives(), { tipo: 'espectadores', plataforma: 'twitch', quantidade: 9, inicioMs: null }, agora - 300_000);
  e = aplicarEventoDeLive(e, { tipo: 'transmissao', plataforma: 'twitch', aoVivo: true, inicioMs: null }, agora);
  const r = situacaoDasPlataformas({ lives: e, obs: obsNoAr(), habilitadas: TODAS, agora });
  assert.equal(r.plataformas.twitch.numeroEmMs, agora - 300_000);
});

test('mais plataformas avisando do que saídas do multistream no ar: ficam as que avisaram por último', () => {
  const lives = aplicar([
    { tipo: 'espectadores', plataforma: 'youtube', quantidade: 3, inicioMs: null },
  ], agora - 20 * 60_000);
  const comKick = aplicarEventoDeLive(lives, { tipo: 'espectadores', plataforma: 'kick', quantidade: 5, inicioMs: null }, agora - 30_000);
  const r = situacaoDasPlataformas({ lives: comKick, obs: obsNoAr({ destinos: 1, inicioDestinosMs: agora - 600_000 }), habilitadas: TODAS, agora });
  assert.equal(r.plataformas.kick.noAr, true);
  assert.equal(r.plataformas.youtube.noAr, false, 'o YouTube parou de avisar e só há uma saída');
  assert.equal(r.total, 5);
  const semObs = situacaoDasPlataformas({ lives: comKick, obs: { estado: 'desconhecida', destinos: 0 }, habilitadas: TODAS, agora });
  assert.equal(semObs.plataformas.kick.noAr, true, 'sem leitura do OBS não há saídas para comparar');
});
