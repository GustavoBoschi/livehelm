// Quais resgates o dock pode cumprir ou reembolsar. A Twitch só deixa um aplicativo resolver os resgates das recompensas que ELE criou ("Client-Id must match"):
// as criadas no painel da Twitch (ou por outro bot) só se resolvem lá. A ação Painel: Controles (versão 6) devolve as recompensas com `nossa` (o IsOurs do
// Streamer.bot); sem essa lista (código antigo), vale o que a Twitch já recusou (`deFora`, aprendido no erro). Sem React nem rede.

const MAX_DE_FORA = 100;

// Os ids das recompensas criadas pelo Streamer.bot, ou null se a lista não veio.
export function idsDasNossas(lista) {
  if (!Array.isArray(lista)) return null;
  return new Set(lista.filter(r => r && r.nossa === true && r.id).map(r => String(r.id)));
}

// O dock pode resolver os resgates desta recompensa? Com a lista do Streamer.bot, só as dela (uma recompensa fora da lista foi criada fora dele); sem a lista, todas
// menos as que a Twitch já recusou.
export function podeResolverAqui(rewardId, nossas, deFora) {
  const id = String(rewardId || '');
  if (nossas) return nossas.has(id);
  return !(Array.isArray(deFora) && deFora.includes(id));
}

// Guarda uma recompensa que a Twitch recusou resolver (as mais antigas saem depois de MAX_DE_FORA).
export function anotarDeFora(deFora, rewardId) {
  const lista = Array.isArray(deFora) ? deFora : [];
  const id = String(rewardId || '');
  if (!id || lista.includes(id)) return lista;
  return [...lista, id].slice(-MAX_DE_FORA);
}
