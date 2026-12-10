# QAP Tutor — Instrução Tática por Voz (PWA)

Aplicação web responsiva e instalável (PWA) construída com **Next.js (App Router)**, **React**, **Tailwind CSS**, **JSZip + Mammoth.js**, **Web Audio API** e integração multimodal com **Gemini 2.5 Flash**.

## Recursos Principais
- **Identidade Visual Militar Tática (HUD)**: Preto Fosco (`#11140F`) com grade topográfica, Verde Musgo (`#2E3B27`), Verde Oliva (`#222C1D`), Areia Deserto (`#C8A962`), Off-White (`#E8ECE6`) e tipografia `Chakra Petch` + `Inter` + `JetBrains Mono`.
- **100% Responsivo Desktop & Celular (360px até Widescreen)**:
  - Desktop (`>= 1024px`): Sidebar fixa à esquerda + grade lado a lado (Quadro Tático + Painel de Rádio/PTT).
  - Celular (`< 1024px`): Barra de navegação fixa no rodapé com `env(safe-area-inset-bottom)`, Drawer retrátil de filtros, cabeçalho compacto e botões táteis `>= 48px` com `select-none` e `touch-action: manipulation`.
- **Áudio & Voz Mobile-Safe**: Desbloqueio de `AudioContext` e `speechSynthesis` no primeiro toque, **Screen Wake Lock API**, efeitos sintéticos de rádio (PTT beep + Roger Beep + Pomodoro chime) e alternativa discreta de **Pergunta por Texto**.
- **Importador .DOCX Sequencial + OCR Estrito**: Lê o XML interno preservando a ordem exata de parágrafos, tabelas e imagens embutidas, executa OCR estrito via Gemini 2.5 Flash, classifica nas 6 matérias e gera flashcards em lotes cobrindo 100% do caderno.
- **Caderno Base Pré-Carregado**: Já vem semeado com tópicos, bizus e flashcards das 5 matérias principais (Direito Constitucional, História de Pernambuco, Direitos Humanos, Legislação Especial e Informática).
- **Backup JSON (Desktop <-> Celular)**: Exportação e importação em `.json` com persistência em `LocalStorage`.

## Como Executar Localmente
1. Instale o **Node.js 20+ LTS** (https://nodejs.org/).
2. Copie `.env.example` para `.env.local` e adicione sua chave da API do Google Gemini (`GEMINI_API_KEY`) — ou configure diretamente no botão de Configurações (ícone de engrenagem) dentro do app.
3. Instale as dependências e inicie o servidor:
   ```bash
   npm install
   npm run dev
   ```
4. Acesse `http://localhost:3000` (no celular, na mesma rede Wi-Fi, acesse pelo IP local ou faça deploy na Vercel para instalar como PWA via "Adicionar à Tela Inicial").
