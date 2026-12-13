import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ehResgateDeVoz, nomesDasRecompensas, mudoDoAviso, mudoDaGlobal, VARIAVEL_DAS_VOZES } from '../src/vozes.js';
import { converterEventoStreamerbot } from '../src/streamerbot.js';
import { passaNaAba } from '../src/alertas.js';

const ligado = (recompensas = 'Voz do Robô') => ({ ligado: true, fonte: 'Creati', comandoPular: '!skiptts', recompensas });
const resgate = (parte = {}) => ({ plataforma: 'twitch', evento: 'reward', titulo: 'Voz do Robô', texto: 'olá chat', ...parte });

test('só as recompensas marcadas como de voz: lista vazia = nenhuma', () => {
  assert.equal(ehResgateDeVoz(resgate(), ligado()), true);
  assert.equal(ehResgateDeVoz(resgate(), ligado('')), false);
  assert.equal(ehResgateDeVoz(resgate({ titulo: 'Hidratar' }), ligado('  ')), false);
  assert.equal(ehResgateDeVoz(resgate(), ligado([])), false);
});

test('a lista pode ser marcada (array de títulos, com vírgula no nome) ou digitada (texto separado por vírgula)', () => {
  assert.equal(ehResgateDeVoz(resgate({ titulo: 'Fala, Mago' }), ligado(['Fala, Mago', 'Voz da Vovó'])), true);
  assert.equal(ehResgateDeVoz(resgate({ titulo: 'Fala' }), ligado(['Fala, Mago'])), false);
  assert.deepEqual(nomesDasRecompensas(['  Voz do Robô ', '']), ['voz do robo']);
  assert.deepEqual(nomesDasRecompensas('a, b'), ['a', 'b']);
});

test('o nome da lista casa sem diferenciar acento, maiúscula e espaços', () => {
  assert.equal(ehResgateDeVoz(resgate(), ligado(' voz  do robo , Voz da Vovó')), true);
  assert.equal(ehResgateDeVoz(resgate({ titulo: 'VOZ DA VOVO' }), ligado('voz do robo, voz da vovó')), true);
  assert.equal(ehResgateDeVoz(resgate({ titulo: 'Hidratar' }), ligado('voz do robo')), false);
});

test('sem texto, fora da Twitch, outro alerta ou recurso desligado: não é de voz', () => {
  assert.equal(ehResgateDeVoz(resgate({ texto: '   ' }), ligado()), false);
  assert.equal(ehResgateDeVoz(resgate({ plataforma: 'kick' }), ligado()), false);
  assert.equal(ehResgateDeVoz(resgate({ evento: 'cheer' }), ligado()), false);
  assert.equal(ehResgateDeVoz(resgate(), { ...ligado(), ligado: false }), false);
  assert.equal(ehResgateDeVoz(resgate(), undefined), false);
});

test('resgate de voz aparece na Tudo e na aba da Twitch mesmo com o resgate de pontos desligado no chat geral', () => {
  const voz = { tipo: 'alerta', evento: 'reward', plataforma: 'twitch', voz: true };
  const comum = { tipo: 'alerta', evento: 'reward', plataforma: 'twitch' };
  assert.equal(passaNaAba(voz, 'tudo', { reward: false }), true);
  assert.equal(passaNaAba(voz, ['twitch'], { reward: false }), true);
  assert.equal(passaNaAba(voz, ['kick'], { reward: false }), false);
  assert.equal(passaNaAba(voz, 'alertas', { reward: false }), true);
  assert.equal(passaNaAba(comum, 'tudo', { reward: false }), false);
});

test('o aviso do Silenciar vozes (Painel: Controles v5) chega como General.Custom: objeto, texto ou envelope', () => {
  const aviso = { event: { source: 'Custom', type: 'LivehelmVozes' }, data: { mudo: true } };
  const custom = data => ({ event: { source: 'General', type: 'Custom' }, data });
  assert.equal(mudoDoAviso(custom(aviso)), true);
  assert.equal(mudoDoAviso(custom(JSON.stringify({ ...aviso, data: { mudo: false } }))), false);
  assert.equal(mudoDoAviso(custom({ data: aviso })), true);
  assert.equal(mudoDoAviso(custom({ event: { type: 'LivePix' }, data: { id: 1 } })), null);
  assert.equal(mudoDoAviso(custom({ event: { type: 'LivehelmVozes' }, data: { mudo: 'talvez' } })), null);
  assert.deepEqual(converterEventoStreamerbot(custom(aviso)), { tipo: 'vozes', mudo: true });
});

test('o estado guardado vem do GetGlobal persistente; sem a variável, null', () => {
  const r = valor => ({ status: 'ok', variables: { [VARIAVEL_DAS_VOZES]: { value: valor } } });
  assert.equal(mudoDaGlobal(r(true)), true);
  assert.equal(mudoDaGlobal(r('False')), false);
  assert.equal(mudoDaGlobal({ status: 'error' }), null);
  assert.equal(mudoDaGlobal({ status: 'ok', variables: {} }), null);
  assert.equal(mudoDaGlobal(null), null);
});
