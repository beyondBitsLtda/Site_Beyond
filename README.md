# Beyond Bits — site

Site institucional da Beyond Bits, publicado no GitHub Pages em [beyond.dev.br](https://beyond.dev.br). É HTML, CSS e
JavaScript puros, sem etapa de build: o que está no repositório é o que vai para o ar.

---

## Desempenho: a janela, ou "só existe o que está perto da tela"

A home é longa e pesada: céus estrelados desenhados em canvas, cenas 3D gravadas em vídeo, capturas de sites
em alta resolução no outdoor, dezenas de animações CSS. Se tudo isso ficasse vivo o tempo todo, a página
gastaria memória e processamento com coisas que o visitante não está vendo, e a rolagem travaria em máquinas
modestas e no celular.

A solução é um algoritmo que chamamos de **janela**, inspirado no motor do Doom. Ele está em
[js/cenas.js](js/cenas.js), na parte 6 (`var janela = (function () { ... })()`), e é exposto como
`Cenas.janela`.

### A ideia, emprestada do Doom

O Doom (id Software, 1993) rodava em computadores fracos porque separava o trabalho caro do trabalho barato:

- **Antes de o jogo rodar**, um programa chamado *node builder* pré-processava cada mapa e o cortava numa
  árvore BSP (*binary space partitioning*). Esse trabalho é caro, mas acontece uma vez só, fora do jogo.
- **A cada quadro**, o motor percorria essa árvore a partir da posição do jogador e, com contas simples sobre as
  caixas que envolvem cada ramo, descartava regiões inteiras fora do campo de visão sem olhar para elas. Só o
  que estava no campo de visão era desenhado.

A janela aplica o mesmo princípio à rolagem da página:

| No Doom | Na janela |
|---|---|
| O mapa | A página, dividida em blocos |
| O *node builder* pré-calcula a BSP | `medir()` guarda o topo e a base de cada bloco, só quando o layout muda |
| A posição e o campo de visão do jogador | A posição da rolagem, a altura da tela e uma margem que cresce com a velocidade |
| Descarta ramos fora da vista com contas simples | Classifica cada bloco com subtração e comparação, sem perguntar nada ao navegador |
| Só desenha o que está na vista | Só anima, toca e desenha o que está na tela; o que está longe é pausado ou liberado |

Não há uma árvore BSP de verdade, porque não precisa: a página é uma linha vertical com uns quinze blocos, e uma
lista simples resolve. O que veio do Doom é o princípio: **medir caro uma vez, decidir barato a cada quadro**.

### Os blocos

A página é dividida em blocos: as seções e as partes grandes de dentro delas. A lista fica em `SELETORES`:

```js
var SELETORES = ['#inicio', '#solucoes', '#depoimentos', '#projetos', '#proj-sistemas', '#proj-sistemas > .mock-cena',
  '#tremDivisa', '#proj-sites', '#proj-lab', '#lisaHero', '#proj-lab > .mock-cena', '#processo', '#seguranca', '#contato', 'footer'];
```

Cada bloco guarda:

| Campo | O que é |
|---|---|
| `topo`, `base` | Posição do bloco na página inteira, em px (não na tela) |
| `visivel` | Se está na tela agora |
| `perto` | Se está dentro da margem de carregamento |
| `carregado` | Se os recursos pesados dele estão em memória |
| `longeDesde` | Desde quando está longe o bastante para ser liberado |
| `obs` | Quem quer ser avisado das mudanças (ver [Usando em código novo](#usando-em-código-novo)) |

Quando alguém observa um elemento que não está na lista, vale o **bloco mais de dentro** que o contém
(`blocoDe()`). Se nenhum bloco o contém, o próprio elemento vira um bloco novo.

### Medir pouco: o pré-cálculo

Perguntar a posição de um elemento ao navegador (`getBoundingClientRect`) pode forçar o recálculo do layout, que
é justamente o que trava a rolagem. Por isso a janela **nunca mede durante a rolagem**.

`medir()` lê a posição de todos os blocos de uma vez e guarda em coordenadas da página
(`topo = rect.top + scrollY`). Como a posição na página não muda quando se rola, a medida continua valendo. Ela só
é refeita quando o layout realmente muda:

- ao carregar a página (`load`) e quando as fontes terminam de chegar (`document.fonts.ready`);
- ao redimensionar a janela (`resize`);
- quando qualquer bloco muda de tamanho (`ResizeObserver`, agrupado em 60 ms), por exemplo uma imagem que
  carregou ou um texto que entrou;
- quando um bloco novo é criado.

### Contar muito: o que acontece a cada quadro de rolagem

O evento `scroll` (passivo) só agenda uma atualização para o próximo quadro (`requestAnimationFrame`). Vários
eventos no mesmo quadro viram uma atualização só. Em `atualizar()`:

**1. Direção e velocidade.** A janela compara a rolagem com a do quadro anterior:

```js
var dy = y - yAnt, dt = Math.max(1, agora - tAnt);
if (Math.abs(dy) > 1) dir = dy > 0 ? 1 : -1;                     // descendo ou subindo
vel = dt > 400 ? 0 : vel * 0.6 + (Math.abs(dy) / dt) * 0.4;      // px por ms, suavizada
```

A velocidade é uma média móvel (60% da anterior, 40% da nova), para um tranco isolado não disparar nada. Depois
de 400 ms parado, ela volta a zero.

**2. As margens.** A partir da altura da tela (`vh`):

```js
var frente = vh * 1.5 + Math.min(vh * 3, vel * 700);   // à frente, na direção da rolagem
var tras   = vh * 0.6;                                  // atrás
var folga  = vh * 0.05;                                 // tolerância para contar como "na tela"
```

A margem da frente é de 1,5 tela com a página parada, mais **a distância que o visitante percorre em 0,7 s na
velocidade atual**, até 3 telas extras (4,5 no máximo). Quem rola devagar carrega pouco à frente; quem desce
rápido ganha uma margem maior, e o próximo bloco já está pronto quando aparece. Atrás, a margem é pequena: quem
desce a página raramente volta, e se voltar, o bloco ainda está carregado (ver
[Carregar cedo, soltar tarde](#carregar-cedo-soltar-tarde)).

**3. A classificação de cada bloco**, só com conta:

```js
var acima  = y - b.base;              // > 0: o bloco ficou acima da tela
var abaixo = b.topo - (y + vh);       // > 0: o bloco está abaixo da tela
var visivel = acima < folga && abaixo < folga;
var dist    = visivel ? 0 : Math.max(acima, abaixo);
var aFrente = (dir > 0 && abaixo > 0) || (dir < 0 && acima > 0);
var perto   = visivel || dist <= (aFrente ? frente : tras);
```

Com quinze blocos, são quinze subtrações e comparações por quadro: custo desprezível, sem nenhuma consulta ao
layout.

**4. As zonas.** Com a página descendo, a janela enxerga a página assim:

```
        ┌──────────────────────────┐
        │                          │   longe   → animações paradas, camadas decorativas escondidas;
        │                          │             a mais de 2,5 telas por 3 s, os recursos são soltos
        ├──────────────────────────┤ ← 0,6 tela acima
        │          perto           │   carregado, mas parado
        ╞══════════════════════════╡ ← topo da tela
        │                          │
        │         visível          │   anima, toca, desenha
        │                          │
        ╞══════════════════════════╡ ← base da tela
        │                          │
        │          perto           │   carregado, mas parado
        │      (1,5 tela + a       │
        │   distância de 0,7 s)    │
        ├──────────────────────────┤
        │                          │   longe
        └──────────────────────────┘
              ↓ direção da rolagem
```

Subindo, as margens se invertem: a margem grande fica acima da tela, a pequena abaixo.

### Os estados

| Estado | Condição | O que acontece |
|---|---|---|
| **visível** | Na tela, com 5% de folga | Anima, toca, desenha. Sem as classes `parado` e `longe`. |
| **perto** | Fora da tela, mas dentro da margem (frente ou trás) | Tudo carregado e pronto, mas parado. Classe `parado`. |
| **longe** | Além da margem | Classes `parado` e `longe`: animações CSS paradas e camadas decorativas escondidas. Os recursos ainda estão em memória. |
| **solto** | Longe, a mais de 2,5 telas, por 3 s seguidos | O que pesa na memória (vídeos, céus, capturas) é liberado. Volta sozinho quando o bloco chega perto de novo. |

Cada mudança de estado avisa quem está observando o bloco:

| Aviso | Quando |
|---|---|
| `carregar` | O bloco entrou em "perto" e não estava carregado (uma vez por ciclo) |
| `mostrar` | O bloco entrou na tela |
| `esconder` | O bloco saiu da tela |
| `soltar` | O bloco ficou longe o bastante, por tempo o bastante |

### Carregar cedo, soltar tarde

Os limites de carregar e de soltar são diferentes de propósito (histerese):

- **carrega** a até 1,5 tela à frente (mais, rolando rápido);
- **solta** só a mais de 2,5 telas **e** depois de 3 s seguidos lá.

Sem essa diferença, quem rola para cima e para baixo perto de um limite faria o bloco carregar e soltar sem
parar, e cada recarga custa (decodificar um vídeo, restaurar um céu). Com ela, um bloco só é liberado quando
o visitante claramente foi embora dele.

Como a página pode ficar parada enquanto um bloco espera os 3 s, a janela agenda uma nova conferência para depois
da espera (`setTimeout(agendarJanela, ESPERA + 50)`). Assim a liberação acontece mesmo sem rolagem.

### Quem obedece à janela

**O CSS** ([css/vitrine.css](css/vitrine.css), seção "a janela"):

```css
.parado *, .parado *::before, .parado *::after { animation-play-state: paused !important; }
.longe .depo-ceu, .longe .vit-ceu, .longe .ciclo-fundo, .longe .beco-fundo,
.longe .seg-ceu, .longe .seg-nave-rota, .longe .space-bg, .longe .space-frente, .longe .sat-track { visibility: hidden; }
```

- Fora da tela, nenhuma animação CSS do bloco roda.
- Longe, as camadas decorativas grandes (céus, órbitas, naves) ficam invisíveis, e o navegador deixa de
  pintá-las e compô-las. A escolha é `visibility: hidden`, e não `display: none`, porque o tamanho do bloco
  não muda e o layout não precisa ser refeito.

**Os recursos pesados**, via `Cenas.janela.observar`:

| Recurso | Arquivo | `carregar` | `mostrar` / `esconder` | `soltar` |
|---|---|---|---|---|
| Vídeos das cenas 3D | [js/cenas.js](js/cenas.js) (`video()`) | Mostra o primeiro quadro (imagem) e põe o vídeo na fila de carga | Toca / pausa | Pausa, tira o `src` e chama `load()`: libera o tocador, o que já baixou e o decodificador. Fica a imagem. |
| Céus estrelados (depoimentos, projetos) | [js/vitrine.js](js/vitrine.js) (`ceuEstrelado()`) | Restaura a imagem guardada ou redesenha | — | Esvazia os três canvas do céu (de 10 a 30 MB) |
| Rastros de estrelas (soluções, segurança) | [js/vitrine.js](js/vitrine.js) (`rastrosDeEstrelas()`) | Restaura a imagem guardada ou redesenha | — | Esvazia o canvas (de 20 a 30 MB) |
| Capturas de sites no outdoor | [js/beco.js](js/beco.js) (`iniciarCarga()` / `soltarPaginas()`) | Baixa as capturas (HD no computador, SD no celular), a do site no ar primeiro | — | Tira o `src` das imagens (dezenas de MB cada, decodificadas) |
| Cenas que ainda montam em 3D | [js/cenas.js](js/cenas.js) (`preparar()`) | Baixa o Three.js e põe a montagem da cena na fila | — | — |
| A Lisa | [js/vitrine.js](js/vitrine.js) | — | Liga / desliga a conferência do estado da conversa (a cada 150 ms) | — |

**Por que soltar e voltar é rápido: as texturas guardadas.** Desenhar um céu estrelado leva de 100 a 300 ms, e
os rastros de 200 a 400 ms. Se fosse redesenhado toda vez que volta, a rolagem travaria. Por isso
(`texturaGuardada()` em [js/vitrine.js](js/vitrine.js)):

1. Depois que a página carrega, cada céu é desenhado **uma vez**, em segundo plano, em fatias de ~6 ms por quadro
   (`emFatias()`), para nunca segurar a tela.
2. O resultado é guardado como PNG (`canvas.toBlob`, codificado fora da tarefa principal), com algumas centenas de KB
   em vez das dezenas de MB do canvas.
3. Longe, o canvas é esvaziado (`width = height = 0`).
4. Perto de novo, a imagem é decodificada fora da tarefa principal (`createImageBitmap`) e só copiada: poucos ms.

O céu usa sorteio com semente fixa, então, se precisar ser redesenhado (por exemplo, a tela mudou de tamanho),
sai idêntico.

### A fila de trabalho pesado

A janela decide **quando** algo deve carregar. **Quem executa** é a fila de [js/cenas.js](js/cenas.js), parte 4
(`ocioso()` e `proxima()`), que evita que vários carregamentos caiam no mesmo quadro:

- uma tarefa por vez, com `requestIdleCallback` (nos momentos em que o navegador está livre);
- a fila é ordenada pela distância até a tela: **a mais perto primeiro**;
- enquanto o visitante rola, ela espera a rolagem parar (400 ms), **a menos que** a tarefa seja urgente (o bloco
  está a menos de 1,3 tela);
- `Cenas.segurar(ms)` pausa a fila por um tempo, quando outra coisa precisa da placa de vídeo.

### Usando em código novo

Para um recurso pesado obedecer à janela:

```js
Cenas.janela.observar(elemento, {
  carregar: function () { /* baixar, decodificar, desenhar: deixar pronto */ },
  mostrar:  function () { /* entrou na tela: tocar, animar */ },
  esconder: function () { /* saiu da tela: pausar */ },
  soltar:   function () { /* longe há tempo: liberar a memória */ }
});
```

- Todos os avisos são opcionais.
- Vale o bloco mais de dentro que contém o `elemento`.
- Quem se cadastra depois de o bloco já estar carregado ou na tela recebe `carregar` / `mostrar` na hora; não
  precisa conferir o estado antes.
- `soltar` precisa deixar o recurso de um jeito que `carregar` consiga refazer, porque o ciclo se repete quantas
  vezes o visitante subir e descer.
- Os avisos rodam dentro de `try/catch`: um erro num deles não derruba os outros.

Para uma seção nova:

- se ela é grande ou tem algo pesado, acrescente o seletor em `SELETORES`;
- se ela tem uma camada decorativa grande (céu, fundo animado), acrescente a classe na regra `.longe` de
  [css/vitrine.css](css/vitrine.css).

### Conferindo no navegador

No console da home:

```js
Cenas.janela.estado()
// ["inicio:visível", "solucoes:perto", "depoimentos:longe", "projetos:longe(solto)", ...]
```

`(solto)` indica que os recursos do bloco foram liberados. Outras consultas úteis:

| Comando | Mostra |
|---|---|
| `Cenas.pendentes()` | O que está na fila de trabalho pesado, com a distância de cada item até a tela |
| `Cenas.historico()` | O que a fila já executou, quanto tempo levou e se foi urgente ou com a rolagem parada |
| `Cenas.estado()` | As cenas registradas: qual está ativa, a área na tela, o limite de quadros por segundo, a qualidade |

Para ver a janela em ação, abra o DevTools em **Elements**, role a página e observe as classes `parado` e `longe`
entrando e saindo das seções.

### Os números, e onde mudar

Todos estão em [js/cenas.js](js/cenas.js), na função da janela:

| Valor | Padrão | Onde | Efeito |
|---|---|---|---|
| Margem à frente | 1,5 tela | `frente` | Quanto antes um bloco carrega, com a página parada |
| Antecipação pela velocidade | 0,7 s, até 3 telas | `vel * 700`, `vh * 3` | Quanto a margem cresce quando se rola rápido |
| Margem atrás | 0,6 tela | `tras` | Até onde um bloco que ficou para trás continua pronto |
| Folga da tela | 5% da tela | `folga` | Tolerância para contar como visível |
| Distância para soltar | 2,5 telas | `LONGE` | A partir de onde a memória pode ser liberada |
| Espera para soltar | 3000 ms | `ESPERA` | Quanto tempo longe antes de liberar |

Margens maiores deixam tudo mais pronto ao chegar, ao custo de mais memória ocupada. Margens menores economizam
memória, mas aumentam o risco de o visitante ver um bloco ainda carregando.
