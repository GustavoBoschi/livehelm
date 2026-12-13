// Quais itens do feed aparecem em cada aba do chat. Sem React nem DOM.
//
// A aba Alertas mostra todos os alertas, sempre. A aba Tudo mostra as mensagens de todas as plataformas e os alertas escolhidos, e
// cada aba de plataforma mostra o mesmo que a Tudo, só dela. Por padrão (ALERTAS_NO_CHAT_GERAL) os alertas são os de quem seguiu,
// assinou, presenteou, apoiou, resgatou com pontos ou chegou em raid; o resto (anúncio, hype train, votação, previsão e os avisos de
// moderação do dock: banido, silenciado e chat limpo) fica só na aba Alertas. Nas configurações o usuário liga ou desliga cada tipo
// (`escolhas`: { tipo: true | false }); o que ele não escolheu segue o padrão. Um tipo que o catálogo não conhece só aparece na aba
// Alertas.

// Valores de `event` (os de ALERTAS em streamerbot.js, mais 'moderacao' dos avisos do dock) que aparecem no chat geral por padrão.
export const ALERTAS_NO_CHAT_GERAL = new Set([
  'new_follower', 'new_subscriber', 'resub', 'subscription_gift', 'sponsorship', 'membermilestone', 'giftpurchase', 'giftredemption',
  'cheer', 'gift', 'jeweldonation', 'hype_chat', 'superchat', 'supersticker', 'livepix', 'raid', 'reward',
]);

// Os tipos de alerta que as configurações oferecem, por grupo. Tipo novo em ALERTAS (streamerbot.js) entra aqui também.
export const TIPOS_DE_ALERTA = [
  { grupo: 'Seguidores e inscrições', itens: [
    { id: 'new_follower', nome: 'Seguidor (Twitch e Kick) e inscrito (YouTube)' },
    { id: 'new_subscriber', nome: 'Sub novo' },
    { id: 'resub', nome: 'Renovação de sub' },
    { id: 'subscription_gift', nome: 'Sub de presente' },
    { id: 'sponsorship', nome: 'Membro novo (YouTube)' },
    { id: 'membermilestone', nome: 'Renovação de membro (YouTube)' },
    { id: 'giftpurchase', nome: 'Presente de assinatura (YouTube)' },
    { id: 'giftredemption', nome: 'Presente de assinatura recebido (YouTube)' },
  ] },
  { grupo: 'Apoios', itens: [
    { id: 'cheer', nome: 'Bits (Twitch)' },
    { id: 'gift', nome: 'KICKs enviados (Kick)' },
    { id: 'jeweldonation', nome: 'Joias (YouTube)' },
    { id: 'hype_chat', nome: 'Hype Chat (Twitch)' },
    { id: 'superchat', nome: 'Super Chat (YouTube)' },
    { id: 'supersticker', nome: 'Super Sticker (YouTube)' },
    { id: 'livepix', nome: 'Doação (LivePix)' },
  ] },
  { grupo: 'Comunidade', itens: [
    { id: 'raid', nome: 'Raid (Twitch)' },
    { id: 'reward', nome: 'Resgate de pontos' },
    { id: 'hype_train', nome: 'Hype train (Twitch)' },
  ] },
  { grupo: 'Votações e previsões', itens: [
    { id: 'poll', nome: 'Votações' },
    { id: 'prediction', nome: 'Previsões (Twitch)' },
  ] },
  { grupo: 'Avisos', itens: [
    { id: 'upcoming_ad', nome: 'Aviso de anúncio (Twitch)' },
    { id: 'moderacao', nome: 'Banido, silenciado e chat limpo' },
  ] },
];

// Só um valor verdadeiro ou falso em `escolhas` conta como escolha; o resto volta ao padrão.
export const apareceNoChatGeral = (evento, escolhas = {}) => (typeof escolhas[evento] === 'boolean' ? escolhas[evento] : ALERTAS_NO_CHAT_GERAL.has(evento));

// `aba` é 'tudo', 'alertas', o id de uma plataforma ou uma lista de ids de plataformas (várias abas de plataforma marcadas ao mesmo tempo). A aba de uma plataforma mostra o mesmo que a Tudo, só dessa plataforma (as
// mensagens e os alertas escolhidos). Mensagem de plataforma nunca aparece na aba Alertas.
export function passaNaAba(item, aba, escolhas = {}) {
  // A aba AutoMod é só das mensagens retidas; a aba Resgates tem a lista própria (a fila de resgates), então nenhuma linha do feed passa nela.
  if (aba === 'automod') return item.tipo === 'retida';
  if (aba === 'resgates') return false;
  // A mensagem retida pelo AutoMod precisa ser vista: aparece em Tudo, em Alertas e na aba da Twitch.
  if (item.tipo === 'retida') return aba === 'tudo' || aba === 'alertas' || (Array.isArray(aba) ? aba : [aba]).includes(item.plataforma);
  // O resgate de voz (vozes.js) tem o botão Pular, que precisa estar à mão: aparece no chat geral mesmo com o resgate de pontos desligado nas escolhas.
  if (item.voz && aba !== 'alertas') return aba === 'tudo' || (Array.isArray(aba) ? aba : [aba]).includes(item.plataforma);
  if (aba === 'tudo') return item.tipo !== 'alerta' || apareceNoChatGeral(item.evento, escolhas);
  if (aba === 'alertas') return item.tipo === 'alerta';
  const plataformas = Array.isArray(aba) ? aba : [aba];
  return plataformas.includes(item.plataforma) && (item.tipo === 'chat' || apareceNoChatGeral(item.evento, escolhas));
}
