# Auto Legenda — versão aprimorada

## Funcionalidades
- Interface responsiva para desktop e celular.
- Câmera frontal/traseira.
- Prévia de vídeo ao vivo e legenda sobreposta.
- Gravação de vídeo com legenda desenhada no arquivo final.
- Download WebM e legenda SRT.
- Tela cheia com tentativa de bloqueio de orientação vertical/horizontal.
- PWA: instalação pelo navegador quando o navegador oferece o prompt.
- Cores experimentais associadas a faixas de pitch estimadas do áudio.

## Como testar no Windows
1. Extraia o ZIP e abra a pasta no VS Code.
2. Inicie Live Server na página `index.html`, ou execute `py -m http.server 8000`.
3. Acesse `http://localhost:8000` e permita câmera/microfone.
4. Ative a câmera, ajuste vertical/horizontal, inicie gravação e teste tela cheia.

## Instalar no celular
É necessário publicar a pasta em um endereço HTTPS.
- Android: abra no Chrome e use o botão Instalar quando ele aparecer; se não aparecer, menu do Chrome > Instalar app / Adicionar à tela inicial.
- iPhone/iPad: abra no Safari > Compartilhar > Adicionar à Tela de Início. O iOS não oferece o mesmo prompt de instalação automática do Chrome Android.

## Limitações reais importantes
1. SpeechRecognition não é compatível com todos os navegadores. Chrome/Edge em versões recentes são os ambientes mais indicados; Safari/iOS pode não oferecer reconhecimento ao vivo.
2. As cores por voz nesta versão são experimentais: a análise de pitch (frequência fundamental) separa trechos por faixas aproximadas de tom. Isso NÃO é identificação biométrica nem diarização confiável. Uma mesma pessoa pode mudar de faixa e pessoas com tons parecidos podem receber a mesma cor. A transcrição do navegador também não fornece identificação do locutor.
3. Para identificação profissional de cada pessoa, em especial vozes simultâneas, será preciso integrar serviço/modelo de diarização de locutores e transcrição com timestamps. Isso normalmente requer backend ou processamento dedicado, e pode ter custos.
4. O vídeo exportado é WebM. Compatibilidade com editores e players varia; para MP4/H.264 é necessário transcodificar.
5. O navegador precisa de HTTPS ou localhost para câmera/microfone. A instalação PWA exige HTTPS (exceto localhost).
6. O navegador pode enviar áudio ao provedor de reconhecimento de fala conforme as políticas do navegador. A gravação local não é enviada pelo app a um servidor próprio.

Esta é uma versão funcional de protótipo avançado, não um aplicativo nativo APK/IPA nem uma solução de diarização profissional certificada.
