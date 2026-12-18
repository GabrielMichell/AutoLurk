# AutoLurk no Safari

O Safari não instala extensão de zip como os outros navegadores: a
Apple exige converter o pacote com o **Xcode**, num Mac, e assinar o
aplicativo. Por isso não existe um zip pronto para Safari neste
repositório — mas o código é o mesmo do pacote Chromium/Firefox.

## Como converter (num Mac com Xcode instalado)

1. Baixe o pacote `autolurk-vX.Y.Z-chromium.zip` e descompacte.
2. No Terminal, rode o conversor da Apple apontando para a pasta
   descompactada:

   ```sh
   xcrun safari-web-extension-converter caminho/para/autolurk
   ```

3. O Xcode abre com um projeto novo. Rode o projeto (▶) uma vez para
   registrar a extensão.
4. No Safari, ative em **Ajustes → Extensões → AutoLurk** e permita o
   acesso a `twitch.tv`, `kick.com` e `decapi.me` quando ele pedir.

## Limitações no Safari

- Sem conta de desenvolvedor Apple, a extensão convertida só roda no
  seu Mac e pode precisar ser reativada após reiniciar o Safari
  (**Desenvolver → Permitir extensões não assinadas**).
- Para distribuir para outras pessoas, é preciso conta de
  desenvolvedor Apple e passar pela revisão da App Store.
- Notificações e o selo no ícone podem se comportar diferente do
  Chromium/Firefox; o lurk em segundo plano, a troca por
  raid/fechamento e o painel funcionam da mesma forma.
