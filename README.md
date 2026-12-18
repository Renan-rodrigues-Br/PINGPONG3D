# Ping-pong 3D

Jogo de tênis de mesa 3D no navegador (Three.js r128, HTML único, sem build). Contra o computador ou online com um amigo, até 11 pontos.

## Como rodar
Abra `index.html` por um servidor local (por exemplo `python3 -m http.server`) e acesse no navegador. No celular, a partida abre em tela cheia.

## Controles
- **Gesto (padrão):** o atleta vai sozinho até a bola. Deslize (dedo ou mouse segurando) na hora da batida: ↑ topspin, ↓ corte, rápido para cima em bola alta = smash, curva = efeito lateral, curtinho = curta, devagar = precisão, toque = normal. A direção do deslize é para onde a bola vai.
- **Clássico** (escolha no menu):
- Mouse ou dedo: move a raquete.
- Espaço, clique, toque ou botão **Bater**: bate na bola. O momento conta: PERFEITO, BOM, ADIANTADO ou ATRASADO.
- Teclas 1 a 7 ou botões: Curta, Normal, Forte, Top, Corte, Lado, Precisão.
- Combinações: Q + Espaço (topspin), E + Espaço (lateral), C + Espaço (corte), Shift + Espaço (smash), Ctrl + Espaço (precisão). Dá para trocar no menu.
- 🎥: câmera normal, perto ou primeira pessoa.

## Estrutura
- `index.html`: jogo, física (240 Hz, ar, efeito Magnus, rede), regras, placar, IA e online.
- `arenas.js`: 5 arenas, 5 mesas e torcida.
- `crowd-audio.js` e `assets/audio/`: sons da torcida.
- `chars/` e `data/characters.json`: personagens 3D.
- `assets/`: modelos GLB.
