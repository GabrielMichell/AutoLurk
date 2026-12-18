# 📥 Tutorial de instalação do AutoLurk

Passo a passo completo, para quem nunca instalou uma extensão na mão.
Leva uns 2 minutos. 🙂

> **Antes de começar**
>
> - Esteja **logado na Twitch** (e/ou na Kick) no navegador onde vai
>   instalar — é assim que o lurk conta como a sua conta. A extensão
>   **nunca pede login nem senha**.
> - Não apague a pasta descompactada depois: a extensão roda a partir
>   dela. Guarde num lugar fixo, tipo `Documentos/AutoLurk`.

## 1. Baixe o pacote certo para o seu navegador

Na página do projeto, baixe o zip da versão mais recente:

| Seu navegador | Pacote para baixar |
| --- | --- |
| Chrome, Edge, Brave, Opera, Opera GX, Vivaldi, Arc | `autolurk-vX.Y.Z-chromium.zip` |
| Firefox, Zen, Waterfox, LibreWolf | `autolurk-vX.Y.Z-firefox.zip` |
| Safari | Veja o [guia do Safari](SAFARI.md) (precisa de um Mac) |

Descompacte o zip. Dentro dele tem uma pasta chamada **`autolurk`** —
é ela que você vai selecionar nos passos abaixo (a pasta que contém
o arquivo `manifest.json`).

## 2. Instale no seu navegador

### 🟣 Chrome

1. Na barra de endereço, digite `chrome://extensions` e aperte Enter.
2. No canto superior direito, ligue o **Modo do desenvolvedor**.
3. Clique em **Carregar sem compactação**.
4. Selecione a pasta **`autolurk`** descompactada e confirme.
5. Pronto: o painel do AutoLurk abre sozinho numa aba nova. 🎉
6. Para deixar o ícone visível: clique na pecinha de quebra-cabeça
   🧩 na barra do Chrome e fixe o **AutoLurk** com o alfinete 📌.

### 🔵 Edge

1. Digite `edge://extensions` na barra de endereço.
2. No menu da esquerda, ligue o **Modo de desenvolvedor**.
3. Clique em **Carregar sem compactação**.
4. Selecione a pasta **`autolurk`** e confirme. O painel abre sozinho.
5. Fixe o ícone na barra pelo menu de extensões, se quiser.

### 🦁 Brave

1. Digite `brave://extensions` na barra de endereço.
2. Ligue o **Modo do desenvolvedor** (canto superior direito).
3. Clique em **Carregar sem compactação** e selecione a pasta
   **`autolurk`**. O painel abre sozinho.

### 🔴 Opera e Opera GX

1. Digite `opera://extensions` na barra de endereço.
2. Ligue o **Developer mode** (Modo do desenvolvedor), no canto
   superior direito.
3. Clique em **Load unpacked** e selecione a pasta **`autolurk`**.
   O painel abre sozinho.

### 🟠 Vivaldi

1. Digite `vivaldi://extensions` na barra de endereço.
2. Ligue o **Modo do desenvolvedor** (canto superior direito).
3. Clique em **Carregar sem compactação** e selecione a pasta
   **`autolurk`**. O painel abre sozinho.

### 🦊 Firefox (e Zen, Waterfox, LibreWolf)

1. Digite `about:debugging#/runtime/this-firefox` na barra de endereço.
2. Clique em **Carregar extensão temporária...**
3. Selecione o arquivo **`manifest.json`** dentro da pasta
   **`autolurk`** descompactada. O painel abre sozinho.

> ⚠️ **No Firefox a instalação é temporária**: ao fechar o navegador,
> a extensão some e é preciso repetir os 3 passos acima (seus
> favoritos e opções ficam salvos e voltam sozinhos). Para instalar
> de forma permanente, o pacote precisa ser assinado pela Mozilla.

## 3. Primeiro uso

1. No painel que abriu, confira no topo se a sua conta da Twitch foi
   detectada. Se não foi, abra a Twitch, faça login normalmente e
   volte ao painel — a detecção é automática.
2. Adicione seus canais favoritos:
   - **🔄 Importar da Twitch** traz os canais que você já segue
     (mostra só os online); ou
   - adicione um por um pelo nome ou link, na seção de adicionar.
3. **Arraste os cards** para deixar na ordem de prioridade: o
   **#1 é o seu favorito principal** e é ele quem fica no lurk
   sempre que estiver online.
4. Aperte **▶️ Iniciar lurk**. A extensão abre a live do favorito
   online de maior prioridade numa aba em segundo plano, mutada e
   em 160p — e troca sozinha quando a live fechar ou der raid.
5. Pode fechar a aba do painel: o lurk continua. Para voltar, clique
   no ícone da extensão.

## 4. Como atualizar para uma versão nova

1. Baixe o zip novo e descompacte.
2. Copie os arquivos novos **por cima dos antigos, na mesma pasta**
   onde a extensão já está instalada.
3. Volte à página de extensões do navegador e clique em
   **Recarregar** 🔄 no card do AutoLurk.

Assim seus favoritos, opções e estatísticas são mantidos. (Se você
instalar numa pasta diferente, o navegador trata como outra extensão
e começa do zero.)

## 5. Como desinstalar

Na página de extensões do navegador, clique em **Remover** no card
do AutoLurk. Depois, se quiser, apague a pasta descompactada.

## ❓ Problemas comuns

**O painel não abriu sozinho.**
Clique no ícone do AutoLurk na barra do navegador (ou no menu de
extensões 🧩). Ele abre o painel numa aba própria.

**"Conta da Twitch não detectada" no painel.**
Abra a Twitch nesse mesmo navegador e faça login. A extensão detecta
a conta sozinha a partir daí — ela nunca pede sua senha.

**Nenhuma aba de lurk abriu.**
Confira se você apertou **▶️ Iniciar lurk**, se tem pelo menos um
favorito **online** e se o navegador está aberto. Com a economia
automática ligada e ninguém online, a extensão verifica a cada
5 minutos, então uma live recém-aberta pode levar até isso para ser
percebida (dá para desligar a economia automática nas opções).

**A live abriu com som.**
A aba de lurk já nasce mutada e o mudo é reaplicado a cada troca de
canal. Se você desmutar manualmente com a aba na frente, a extensão
respeita — mute de novo ou volte para outra aba.

**Deu erro ao carregar a pasta.**
Confira se selecionou a pasta que contém o `manifest.json` (a pasta
`autolurk` de dentro do zip), e não o zip fechado nem uma pasta acima
dela. E baixe o pacote certo: **chromium** para Chrome/Edge/Brave/
Opera/Vivaldi, **firefox** para Firefox e derivados.

**Uso outro navegador Chromium que não está na lista.**
Quase certamente funciona com o pacote **chromium**: abra a página de
extensões dele (geralmente `chrome://extensions`), ligue o modo do
desenvolvedor e carregue a pasta `autolurk` sem compactação.

---

Feito por **Gabriel Michel** — GitHub: https://github.com/GabrielMichell
