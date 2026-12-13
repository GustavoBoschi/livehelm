import { test } from 'node:test';
import assert from 'node:assert/strict';
import { podeResolverAqui, idsDasNossas, anotarDeFora } from '../src/recompensas.js';
import { respostaDosControles } from '../src/tagsLista.js';

test('a fila só resolve a recompensa criada pelo Streamer.bot; sem a lista (código antigo), só não resolve a que a Twitch já recusou', () => {
  const nossas = idsDasNossas([{ id: 'a', nossa: true }, { id: 'b', nossa: false }, { id: 'c' }, null, { nossa: true }]);
  assert.deepEqual([...nossas], ['a']);
  assert.equal(podeResolverAqui('a', nossas, []), true);
  assert.equal(podeResolverAqui('b', nossas, []), false);
  assert.equal(podeResolverAqui('z', nossas, []), false, 'recompensa que a lista não tem: criada depois, fora do Streamer.bot');
  assert.equal(podeResolverAqui('b', null, []), true, 'sem a lista, os botões ficam');
  assert.equal(podeResolverAqui('b', null, ['b']), false);
  assert.equal(podeResolverAqui('a', nossas, ['a']), true, 'a lista do Streamer.bot vale mais que o que foi aprendido');
  assert.equal(idsDasNossas(null), null);
  assert.equal(idsDasNossas('x'), null);
});

test('anotar uma recompensa de fora não repete e guarda no máximo 100', () => {
  assert.deepEqual(anotarDeFora(['a'], 'a'), ['a']);
  assert.deepEqual(anotarDeFora(['a'], 'b'), ['a', 'b']);
  assert.deepEqual(anotarDeFora(['a'], ''), ['a']);
  const muitas = Array.from({ length: 100 }, (_, i) => `r${i}`);
  const depois = anotarDeFora(muitas, 'nova');
  assert.equal(depois.length, 100);
  assert.equal(depois[99], 'nova');
  assert.equal(depois[0], 'r1');
});

test('a resposta da Painel: Controles traz a lista de recompensas (versão 6); sem ela, null', () => {
  const r = v => ({ status: 'ok', variables: { painelControles: { value: JSON.stringify(v) } } });
  const com = respostaDosControles(r({ pedido: 'p', ok: true, erro: '', url: '', versao: 6, perfil: null, recompensas: [{ id: 'a', titulo: 'Hidratar', nossa: true }] }), 'p');
  assert.deepEqual(com.recompensas, [{ id: 'a', titulo: 'Hidratar', nossa: true }]);
  const sem = respostaDosControles(r({ pedido: 'p', ok: true, erro: '', url: '', versao: 5, perfil: null }), 'p');
  assert.equal(sem.recompensas, null);
});
