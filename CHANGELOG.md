# Changelog — AutoLurk

## v2.4.4
- Teste do aviso de atualização: se você está vendo isto no painel, funcionou

## v2.4.3
- Botão ? Como funciona no topo, explicando a extensão e como atualizar

## v2.4.2
- Removida a barrinha vazia ao lado do campo de adicionar canal

## v2.4.1
- Revisão da remoção da Kick: canais antigos apagados e botão Twitch removido

## v2.4.0
- Removida a Kick: AutoLurk agora é só Twitch

## v2.3.2
- Kick só dentro do painel, sem aba extra e mutada

## v2.3.1
- Botões Twitch/Kick viram filtro da lista, verdes quando ativados
- Prévia da live da Kick no card
- Prévias atualizam a cada minuto

## v2.3.0
- Lurk da Kick dentro do painel, igual ao da Twitch
- Selo da plataforma com logo e nome em cada card

## v2.2.4
- Removida a importação manual por lista
- Corrigido o aviso de erro da live embutida
- Contador de canais offline ao lado do ao vivo

## v2.2.3
- Painel reabre sozinho ao recarregar ou atualizar a extensão
- Botão Twitch roxo da marca com logo branca; Kick escuro com verde neon

## v2.2.2
- Logos da Twitch e da Kick nos botões de plataforma

## v2.2.1
- Corrige os cards dos favoritos que não apareciam no painel

## v2.2.0
- Favoritos não somem mais ao atualizar (ID fixo da extensão)
- Botão Iniciar lurk verde no cartão de status; Parar lurk vermelho
- Cartão do autor na direita do topo e logo sem quadrado em volta

## v2.1.2
- Aviso de atualização com passo a passo e o que mudou
- Logo bem maior no painel e nome AutoLurk em verde
- Cartão do autor ao lado do nome, botão Iniciar ao lado dele
- Removido o cartão da conta da Twitch do topo

## v1.7.3 — 18/12/2026
- A live agora carrega de verdade em segundo plano, sem precisar
  clicar na aba: o Chrome não descarta mais a aba de lurk, a página
  é avisada como visível para o player carregar, e o play é
  conferido a cada 2s no primeiro minuto após abrir/trocar.

## v1.7.2 — 18/12/2026
- Desempenho: o mudo inicial não observa mais a página inteira sem
  parar (varredura com freio e desligamento ao achar o player),
  a rede de segurança do mudo só acorda se a aba ficar audível e a
  verificação completa consulta mais canais em paralelo.

## v1.7.1 — 18/12/2026
- Correção reforçada do mudo: ao trocar de live (fechamento/raid),
  a aba já navega mutada, o mudo é reaplicado à força após a troca,
  qualquer som na aba de lurk em segundo plano é remutado na hora e
  o player já nasce mutado com volume zero.

## v1.7.0 — 18/12/2026
- Versão multi-navegador: pacote Chromium (Chrome, Edge, Brave,
  Opera, Opera GX, Vivaldi, Arc) e pacote Firefox (Firefox, Zen,
  Waterfox, LibreWolf), gerados de um código só por `tools/build.py`.
- Tutorial de instalação passo a passo para cada navegador
  (`docs/INSTALACAO.md`) e guia do Safari (`docs/SAFARI.md`).
- Publicado no GitHub com página de apresentação, release com os
  pacotes para download e apresentação no perfil do autor.

## v1.6.4 — 18/12/2026
- Correção: depois de uma raid, a live nova na aba de lurk abria
  desmutada. Agora o mudo é reaplicado a cada troca de canal e
  garantido no player enquanto a aba está em segundo plano
  (desmutar manualmente com a aba na frente continua respeitado).

## v1.6.3 — 18/12/2026
- Importação de canais seguidos mais rápida.
- Correção: a mensagem automática podia sair duplicada (`!lurk!lurk`);
  agora ela espera o editor de chat atualizar e confere o campo antes
  de enviar.

## v1.6.2 — 18/12/2026
- Favoritos mostram só os 10 primeiros, com botão para mostrar todos.
- Botão Remover não corta mais no card.
- Ícones que não renderizavam em alguns navegadores trocados por
  equivalentes universais.

## v1.6.1 — 18/12/2026
- A extensão passa a se chamar **AutoLurk** (antes: Meus Lurks).

## v1.6.0 — 18/12/2026
- Economia automática: com ninguém online, verifica só a cada
  5 minutos; com lurk ativo, volta ao ritmo escolhido.

## v1.5.2 — 18/12/2026
- Créditos a Gabriel Michel com link do GitHub no rodapé do painel,
  no README e como autor no pacote.

## v1.5.1 — 18/12/2026
- Mensagem padrão do lurk passa a ser `!lurk` (com migração automática
  de quem ainda tinha o padrão antigo).

## v1.5.0 — 18/12/2026
- Visual novo roxo/rosa/ciano em gradiente e ícones em seções, botões,
  opções e estatísticas.

## v1.4.1 — 18/12/2026
- Estatísticas separadas por canal (total, hoje, 7 dias, pontos/bônus
  e drops), mantendo o total geral no topo.

## v1.4.0 — 18/12/2026
- Otimização geral de consumo: verificação econômica, heartbeat mais
  espaçado em abas não gerenciadas, bônus a cada 30s, painel sem
  redesenhar à toa e opção de verificar a cada 5 minutos.

## v1.3.2 — 18/12/2026
- Importar/exportar canais no topo do painel, de fácil acesso.

## v1.3.1 — 18/12/2026
- Importação mostra só os canais online (ou só 10 se ninguém estiver
  online), com botão opcional para mostrar todos.

## v1.3.0 — 18/12/2026
- Correções da importação de seguidos e da mensagem automática.
- Cards sem setas de prioridade: só arrastar para ordenar.
- Estatísticas com total de horas, horas de hoje, total de drops e
  total de pontos.

## v1.2.0 — 18/12/2026
- Qualidade mínima 160p só na aba de lurk.
- Mensagem automática configurável no chat.
- Resgate de bônus de pontos, importar seguidos/backup,
  estatísticas/histórico e aviso/resgate de drops
  (automações desligadas por padrão).

## v1.1.0 — 18/12/2026
- Painel de configuração em aba própria, com fotos dos canais,
  status ao vivo/offline e reordenação por arrastar.
- Sem pedir login/senha: usa a Twitch já logada no navegador.
- Lurk sempre em segundo plano, sem interferir no uso.

## v1.0.0 — 18/12/2026
- Primeira versão: favoritos Twitch/Kick em ordem de prioridade,
  lurk automático no favorito online de maior prioridade e troca
  automática quando a live fecha ou dá raid.
