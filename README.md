<p align="center">
  <img src="docs/banner.svg" alt="AutoLurk" width="100%">
</p>

<p align="center">
  <img alt="Versão" src="https://img.shields.io/badge/vers%C3%A3o-1.7.0-9146ff">
  <img alt="Navegadores" src="https://img.shields.io/badge/Chrome%20%7C%20Edge%20%7C%20Brave%20%7C%20Opera%20%7C%20Vivaldi%20%7C%20Firefox-multi--navegador-22d3ee">
  <img alt="Manifest V3" src="https://img.shields.io/badge/Manifest-V3-ff4ecd">
  <img alt="Sem login" src="https://img.shields.io/badge/login-n%C3%A3o%20pede-2ecc71">
</p>

Extensão de navegador que mantém no **lurk** a sua live favorita online de maior prioridade,
**sempre em segundo plano**, sem pedir login ou senha.

Clique no ícone da extensão e abre o **painel de configuração** numa aba
própria: cards com a foto de cada canal, prévia da live de quem está
online, selo **AO VIVO / Offline**, prioridade e opções. Arraste os cards
para mudar a ordem dos favoritos — o primeiro da lista é o favorito
principal.

## ⬇️ Baixar a extensão pronta

**[⬇️ Baixar para Chrome, Edge, Brave, Opera, Vivaldi e Arc](https://github.com/GabrielMichell/AutoLurk/releases/latest/download/autolurk-v1.7.0-chromium.zip)** · **[⬇️ Baixar para Firefox](https://github.com/GabrielMichell/AutoLurk/releases/latest/download/autolurk-v1.7.0-firefox.zip)**

Baixou? Siga o [tutorial de instalação passo a passo](docs/INSTALACAO.md). Os arquivos do código-fonte ficam na raiz deste repositório (`manifest.json`, `background.js`, `content.js`, `options.html` etc.).

## 📸 O painel do AutoLurk

<p align="center">
  <img src="docs/painel.png" alt="Painel de configuração do AutoLurk" width="100%">
</p>

## Como funciona

1. Você monta a lista de canais favoritos **na ordem de prioridade**
   (Twitch e/ou Kick, pode misturar; dá para colar vários links de uma vez
   ou importar os canais que você já segue na Twitch).
2. Ao iniciar, a extensão verifica quem está online e abre, numa aba
   **em segundo plano e mutada**, o primeiro favorito online da lista.
   Essa aba nunca é trazida para a frente do que você está fazendo.
3. Se essa live **fechar** ou der **raid** para outro canal, a extensão
   troca a aba escondida automaticamente para o próximo favorito online
   — já mutada, sem seguir a raid.
4. Se ninguém estiver online, ela fecha a aba de lurk e continua
   verificando. Com a **economia automática** ligada (padrão), nesse
   estado ela verifica só a cada 5 minutos; quando alguém abre live,
   volta ao ritmo escolhido no painel.
5. Opcionalmente (ligado por padrão), se um favorito de **maior**
   prioridade abrir live enquanto você está no lurk de outro, ela sobe
   para ele — mas **espera** se você estiver assistindo à aba atual.

## Recursos

- **Painel bonito em aba própria**, com fotos dos canais, prévia das
  lives online, status ao vivo/offline e ícones em tudo.
- **Favoritos em ordem de prioridade**, reordenáveis arrastando os cards.
  O painel mostra os 10 primeiros, com botão para mostrar todos.
- **Importar canais seguidos da Twitch** (mostra só os online; se
  ninguém estiver online, mostra 10) e **exportar/importar backup**
  em JSON, tudo no topo do painel.
- **Qualidade mínima no lurk (160p)** na Twitch, ligada por padrão e
  só na aba de lurk — as lives que você assiste de verdade não são
  afetadas.
- **Mensagem automática ao entrar na live** (desligada por padrão):
  texto configurável (padrão: `!lurk`), uma vez por entrada, com
  proteções anti-spam e respeito a chat restrito.
- **Resgatar bônus de pontos do canal** (desligado por padrão).
- **Drops**: avisar e/ou resgatar automaticamente (desligado por padrão),
  verificando o inventário em segundo plano a cada 30 minutos.
- **Estatísticas de lurk**: total de horas, horas de hoje, drops e
  pontos resgatados — no geral e **separados por canal** — com
  histórico recente de eventos. Tudo só neste navegador.
- **Economia de PC**: entre verificações a extensão dorme; a verificação
  é econômica (para de consultar favoritos quando a decisão já está
  tomada); fotos em cache por 7 dias; painel escondido não renderiza.

| Recurso | O que faz |
| --- | --- |
| ❤️ Favoritos por prioridade | O primeiro online da lista fica no lurk; arraste os cards para reordenar |
| 🔄 Troca automática | Live fechou ou deu raid? Troca sozinho para o próximo favorito, já mutado |
| 🌙 Segundo plano de verdade | A aba de lurk nunca é trazida para a frente do que você está fazendo |
| 📉 Qualidade mínima (160p) | Só na aba de lurk, para gastar pouquíssimo PC e internet |
| 🔋 Economia automática | Ninguém online? Verifica só a cada 5 minutos |
| 📥 Importar da Twitch | Traz os canais que você segue, mostrando só os online |
| 💬 Mensagem automática | Manda `!lurk` (ou o texto que você quiser) ao entrar, com anti-spam |
| 💰 Pontos e 🎁 drops | Resgate opcional do bônus de pontos e dos drops |
| 📊 Estatísticas por canal | Horas, pontos e drops no geral e separados por canal |
| 🌐 Multi-navegador | Pacote Chromium (Chrome/Edge/Brave/Opera/Vivaldi/Arc) e pacote Firefox |

> Mensagem automática, resgate de pontos e resgate de drops são
> automações que a Twitch pode considerar contrárias aos termos dela.
> Elas vêm desligadas; ative apenas se estiver confortável com isso.

## Sem login, sem senha

A extensão **nunca pede login ou senha** e não lê token de sessão.
Ela usa a Twitch/Kick **já logadas neste navegador**: a aba de lurk é
uma aba normal do seu navegador, então o lurk conta como a sua conta.
O painel mostra qual conta da Twitch foi detectada (apenas o cookie
público `login`, que guarda só o nome de usuário).

## Navegadores suportados

Um código só, um pacote para cada família de navegador:

| Pacote | Navegadores |
| --- | --- |
| **Chromium** | Chrome, Edge, Brave, Opera, Opera GX, Vivaldi, Arc e outros baseados em Chromium |
| **Firefox** | Firefox, Zen, Waterfox, LibreWolf e outros derivados do Firefox |
| **Safari** | Conversão com o Xcode num Mac — veja [docs/SAFARI.md](docs/SAFARI.md) |

## Como instalar

> 📥 **Primeira vez instalando extensão na mão?** Siga o
> [**tutorial de instalação passo a passo**](docs/INSTALACAO.md),
> com as instruções de cada navegador e soluções para problemas comuns.

### Chrome, Edge, Brave, Opera, Vivaldi e outros Chromium

1. Baixe o zip **chromium** da versão mais recente e descompacte numa
   pasta que você não vai apagar (a extensão roda a partir dessa pasta).
2. Abra a página de extensões do seu navegador:
   `chrome://extensions`, `edge://extensions`, `brave://extensions`,
   `opera://extensions` ou `vivaldi://extensions`.
3. Ative o **Modo do desenvolvedor**.
4. Clique em **Carregar sem compactação** (no Opera: **Load unpacked**)
   e selecione a pasta descompactada (a que contém o `manifest.json`).
   O painel abre sozinho.
5. Fixe a extensão na barra para abrir o painel com um clique.
6. Adicione seus favoritos na ordem de prioridade e aperte **Iniciar lurk**.

Para atualizar uma instalação existente, substitua os arquivos **na
mesma pasta** e clique em recarregar na página de extensões — assim
favoritos, opções e estatísticas são mantidos.

### Firefox e derivados

1. Baixe o zip **firefox** da versão mais recente e descompacte.
2. Abra `about:debugging#/runtime/this-firefox`.
3. Clique em **Carregar extensão temporária** e selecione o
   `manifest.json` da pasta descompactada. O painel abre sozinho.

> No Firefox, extensão carregada assim é **temporária**: ela some ao
> fechar o navegador. Para instalar de forma permanente, o pacote
> precisa ser assinado pela Mozilla (publicando no
> [addons.mozilla.org](https://addons.mozilla.org) ou com assinatura
> para distribuição própria). Favoritos e opções ficam salvos no
> perfil e voltam ao recarregar a extensão.

Para o lurk contar como view, esteja logado na Twitch/Kick nesse mesmo
perfil do navegador e deixe o navegador aberto.

## Como ela sabe quem está online

- **Twitch**: API pública DecAPI (`decapi.me/twitch/uptime` e
  `/twitch/avatar`). Nenhuma senha, token ou chave é usada.
- **Kick**: endpoint público do canal em `kick.com`.
- **Raid/fechamento**: além da verificação periódica, a extensão observa
  a aba de lurk (banner de raid, tela de offline, redirecionamento)
  para trocar mais rápido.

## Limitações honestas

- Safari exige conversão com o Xcode num Mac e assinatura da Apple
  para distribuir (veja docs/SAFARI.md). No Firefox, a instalação
  permanente exige assinatura da Mozilla.
- A troca pode levar até um ciclo de verificação quando o fechamento
  não é detectado na hora pela aba.
- Se a DecAPI ou o endpoint da Kick saírem do ar, a extensão mantém a
  aba atual e continua tentando; ela não fecha sua live por erro.
- A qualidade mínima de 160p vale para a Twitch; na Kick ela não é forçada.
- Importar seguidos e verificar drops dependem do layout atual das
  páginas da Twitch.

## Licença

Código aberto, licença **MIT**: qualquer pessoa pode usar, copiar e
modificar, mantendo os créditos. Veja o arquivo [LICENSE](LICENSE).

## Créditos

Feito por **Gabriel Michel** — GitHub: https://github.com/GabrielMichell
