# Guia de Refatoração — Organizador de Eventos

Este documento descreve, passo a passo, como evoluir o projeto atual para uma
arquitetura moderna, mais segura, testável e escalável.

---

## Índice

1. [Visão geral do estado atual](#1-visão-geral-do-estado-atual)
2. [Backend — Modernização do Node.js](#2-backend--modernização-do-nodejs)
   - 2.1 [Migrar para ES Modules](#21-migrar-para-es-modules)
   - 2.2 [Variáveis de ambiente com dotenv](#22-variáveis-de-ambiente-com-dotenv)
   - 2.3 [Operações de arquivo assíncronas](#23-operações-de-arquivo-assíncronas)
   - 2.4 [Substituir JSON por banco de dados (SQLite)](#24-substituir-json-por-banco-de-dados-sqlite)
   - 2.5 [Validação com Zod](#25-validação-com-zod)
   - 2.6 [Middleware centralizado de erros](#26-middleware-centralizado-de-erros)
   - 2.7 [Organização em camadas (Controller / Service / Repository)](#27-organização-em-camadas-controller--service--repository)
3. [Frontend — Modernização](#3-frontend--modernização)
   - 3.1 [Eliminar innerHTML e usar templates seguros](#31-eliminar-innerhtml-e-usar-templates-seguros)
   - 3.2 [Substituir alert() por notificações na UI](#32-substituir-alert-por-notificações-na-ui)
   - 3.3 [CSS moderno com variáveis customizadas](#33-css-moderno-com-variáveis-customizadas)
   - 3.4 [Acessibilidade (a11y)](#34-acessibilidade-a11y)
   - 3.5 [Considerar um framework de frontend](#35-considerar-um-framework-de-frontend)
4. [Ferramentas e qualidade de código](#4-ferramentas-e-qualidade-de-código)
   - 4.1 [Testes automatizados](#41-testes-automatizados)
   - 4.2 [Linting e formatação](#42-linting-e-formatação)
   - 4.3 [Docker](#43-docker)
   - 4.4 [CI/CD](#44-cicd)
5. [Estrutura de pastas proposta](#5-estrutura-de-pastas-proposta)
6. [Ordem de execução recomendada](#6-ordem-de-execução-recomendada)

---

## 1. Visão geral do estado atual

| Camada    | Tecnologia         | Observações                                         |
|-----------|--------------------|-----------------------------------------------------|
| Backend   | Express 5 + CommonJS | Leitura/escrita síncrona de arquivo JSON            |
| Frontend  | Vanilla JS (classe ES6) | Manipulação direta do DOM, `innerHTML`, `alert()` |
| CSS       | CSS puro             | Sem variáveis, sem design tokens                    |
| Dados     | `data/events.json`   | Sem concorrência segura, sem índices                |
| Testes    | Nenhum               | —                                                   |
| Lint      | Nenhum               | —                                                   |

### Problemas identificados

- **Segurança**: `innerHTML` com dados do servidor permite XSS.
- **Performance**: Leitura/escrita síncrona (`fs.readFileSync`) bloqueia o event loop.
- **Escalabilidade**: Arquivo JSON não suporta acessos concorrentes.
- **Manutenção**: Toda a lógica de rotas concentrada em um único arquivo, sem
  separação de responsabilidades.
- **Experiência do usuário**: `alert()` para feedback bloqueia a thread da UI.
- **Robustez**: Sem validação estruturada no backend, sem testes, sem linting.

---

## 2. Backend — Modernização do Node.js

### 2.1 Migrar para ES Modules

O Node.js suporta `import`/`export` nativamente. Isso alinha o código com o
padrão do ecossistema JavaScript moderno.

**Antes (CommonJS):**

```javascript
const express = require('express');
const path = require('path');
module.exports = router;
```

**Depois (ES Modules):**

```javascript
import express from 'express';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

export default router;
```

**Como fazer:**

1. Adicionar `"type": "module"` ao `package.json`.
2. Trocar todo `require()` por `import`.
3. Trocar todo `module.exports` por `export default` ou `export`.
4. Usar `node:` prefix nos módulos nativos (`node:fs`, `node:path`, etc.).

---

### 2.2 Variáveis de ambiente com dotenv

Configurações como porta, caminho do banco de dados e segredos não devem ficar
hardcoded.

```bash
npm install dotenv
```

Criar arquivo `.env` na raiz:

```env
PORT=3000
DATABASE_URL=./data/events.db
NODE_ENV=development
```

Carregar no `server.js`:

```javascript
import 'dotenv/config';

const PORT = process.env.PORT || 3000;
```

Criar `.env.example` (sem valores sensíveis) e adicionar `.env` ao `.gitignore`.

---

### 2.3 Operações de arquivo assíncronas

O uso de `readFileSync` e `writeFileSync` bloqueia o event loop do Node.js.
Se o arquivo crescer, toda a aplicação congela durante a leitura/escrita.

**Antes:**

```javascript
const data = fs.readFileSync(DATA_FILE, 'utf-8');
fs.writeFileSync(DATA_FILE, JSON.stringify(events, null, 2));
```

**Depois:**

```javascript
import { readFile, writeFile } from 'node:fs/promises';

async function readEvents() {
    const data = await readFile(DATA_FILE, 'utf-8');
    return JSON.parse(data);
}

async function writeEvents(events) {
    await writeFile(DATA_FILE, JSON.stringify(events, null, 2));
}
```

Todas as rotas que chamam essas funções já são `async`, então basta usar `await`.

---

### 2.4 Substituir JSON por banco de dados (SQLite)

O arquivo JSON atual é relido e reescrito por completo a cada operação. Isso
causa problemas de concorrência e performance conforme os dados crescem.

**Opção recomendada: SQLite com `better-sqlite3`**

```bash
npm install better-sqlite3
```

```javascript
import Database from 'better-sqlite3';

const db = new Database(process.env.DATABASE_URL || './data/events.db');

db.exec(`
    CREATE TABLE IF NOT EXISTS events (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        date TEXT NOT NULL,
        time TEXT NOT NULL,
        location TEXT DEFAULT '',
        description TEXT DEFAULT '',
        category TEXT DEFAULT 'outros',
        created_at TEXT DEFAULT (datetime('now'))
    )
`);

export function getAllEvents() {
    return db.prepare('SELECT * FROM events ORDER BY date, time').all();
}

export function getEventById(id) {
    return db.prepare('SELECT * FROM events WHERE id = ?').get(id);
}

export function createEvent(event) {
    const stmt = db.prepare(`
        INSERT INTO events (id, title, date, time, location, description, category)
        VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    stmt.run(event.id, event.title, event.date, event.time,
             event.location, event.description, event.category);
    return event;
}

export function updateEvent(id, data) {
    const stmt = db.prepare(`
        UPDATE events
        SET title = ?, date = ?, time = ?, location = ?, description = ?, category = ?
        WHERE id = ?
    `);
    return stmt.run(data.title, data.date, data.time,
                    data.location, data.description, data.category, id);
}

export function deleteEvent(id) {
    return db.prepare('DELETE FROM events WHERE id = ?').run(id);
}
```

**Vantagens:**
- Consultas por data/categoria sem carregar tudo em memória.
- Operações atômicas (sem corrupção de arquivo).
- Suporte a índices para consultas rápidas.
- Possibilidade futura de migrar para PostgreSQL com mínimo esforço.

---

### 2.5 Validação com Zod

A validação atual é manual e espalhada nas rotas. Zod permite definir schemas
reutilizáveis com mensagens de erro claras e inferência de tipos.

```bash
npm install zod
```

```javascript
import { z } from 'zod';

const CATEGORIAS = ['trabalho', 'pessoal', 'estudo', 'lazer', 'saude', 'outros'];

export const eventSchema = z.object({
    title: z.string().min(1, 'Título é obrigatório').max(200),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Formato: AAAA-MM-DD'),
    time: z.string().regex(/^\d{2}:\d{2}$/, 'Formato: HH:MM'),
    location: z.string().max(300).default(''),
    description: z.string().max(1000).default(''),
    category: z.enum(CATEGORIAS).default('outros'),
});
```

Uso na rota:

```javascript
router.post('/', (req, res) => {
    const result = eventSchema.safeParse(req.body);
    if (!result.success) {
        return res.status(400).json({ errors: result.error.flatten().fieldErrors });
    }
    // result.data contém os dados validados e tipados
});
```

---

### 2.6 Middleware centralizado de erros

Atualmente, cada rota tem seu próprio `try/catch` com mensagens genéricas. Um
middleware centralizado simplifica o tratamento e permite logging consistente.

```javascript
// src/middlewares/errorHandler.js
export function errorHandler(err, req, res, next) {
    console.error(`[${new Date().toISOString()}] ${err.stack}`);

    if (err.name === 'ValidationError') {
        return res.status(400).json({ error: err.message });
    }

    const status = err.status || 500;
    res.status(status).json({
        error: process.env.NODE_ENV === 'production'
            ? 'Erro interno do servidor'
            : err.message,
    });
}
```

Registrar como último middleware no `server.js`:

```javascript
app.use(errorHandler);
```

Nas rotas, basta usar `next(error)` para delegar ao handler.

---

### 2.7 Organização em camadas (Controller / Service / Repository)

O arquivo `routes/events.js` atual mistura roteamento, lógica de negócio e
acesso a dados. Separar em camadas facilita testes unitários e manutenção.

```
src/
├── controllers/
│   └── eventController.js    ← Recebe req/res, chama o service
├── services/
│   └── eventService.js       ← Lógica de negócio, validação
├── repositories/
│   └── eventRepository.js    ← Acesso ao banco de dados
├── middlewares/
│   └── errorHandler.js       ← Tratamento centralizado de erros
├── schemas/
│   └── eventSchema.js        ← Schemas Zod
└── routes/
    └── events.js              ← Apenas define as rotas e liga ao controller
```

**Exemplo de rota simplificada:**

```javascript
// src/routes/events.js
import { Router } from 'express';
import * as controller from '../controllers/eventController.js';

const router = Router();

router.get('/',    controller.list);
router.get('/:id', controller.getById);
router.post('/',   controller.create);
router.put('/:id', controller.update);
router.delete('/:id', controller.remove);

export default router;
```

---

## 3. Frontend — Modernização

### 3.1 Eliminar innerHTML e usar templates seguros

O código atual injeta dados do servidor diretamente via `innerHTML`, o que
permite ataques XSS se um título de evento contiver HTML malicioso.

**Antes (vulnerável):**

```javascript
dailyEventsContainer.innerHTML = dayEvents.map(event => `
    <div class="event-item">
        <h4>${event.title}</h4>
    </div>
`).join('');
```

**Depois (seguro com DOM API):**

```javascript
function createEventElement(event) {
    const div = document.createElement('div');
    div.className = 'event-item';

    const title = document.createElement('h4');
    title.textContent = event.title; // textContent escapa HTML automaticamente

    div.appendChild(title);
    return div;
}

function renderDailyEvents(events, container) {
    container.replaceChildren(); // limpa sem innerHTML
    events.forEach(event => {
        container.appendChild(createEventElement(event));
    });
}
```

**Alternativa**: Usar `<template>` do HTML para definir o markup e cloná-lo via JS:

```html
<template id="event-template">
    <div class="event-item">
        <div>
            <h4 data-field="title"></h4>
            <p data-field="time"></p>
            <p data-field="location"></p>
            <p data-field="category"></p>
        </div>
        <div class="event-actions">
            <button data-action="edit">Editar</button>
        </div>
    </div>
</template>
```

```javascript
function createEventFromTemplate(event) {
    const template = document.getElementById('event-template');
    const clone = template.content.cloneNode(true);

    clone.querySelector('[data-field="title"]').textContent = event.title;
    clone.querySelector('[data-field="time"]').textContent = event.time;
    clone.querySelector('[data-action="edit"]').addEventListener('click', () => {
        eventManager.editEvent(event.id);
    });

    return clone;
}
```

---

### 3.2 Substituir alert() por notificações na UI

`alert()` bloqueia a thread da UI e proporciona uma experiência ruim. Usar
notificações visuais (toasts) é o padrão moderno.

```javascript
function showToast(message, type = 'success') {
    const toast = document.createElement('div');
    toast.className = `toast toast--${type}`;
    toast.textContent = message;
    toast.setAttribute('role', 'alert');

    document.body.appendChild(toast);

    requestAnimationFrame(() => toast.classList.add('toast--visible'));

    setTimeout(() => {
        toast.classList.remove('toast--visible');
        toast.addEventListener('transitionend', () => toast.remove());
    }, 3000);
}
```

```css
.toast {
    position: fixed;
    bottom: 20px;
    right: 20px;
    padding: 12px 24px;
    border-radius: 8px;
    color: white;
    font-weight: 500;
    opacity: 0;
    transform: translateY(20px);
    transition: opacity 0.3s, transform 0.3s;
    z-index: 1000;
}

.toast--visible {
    opacity: 1;
    transform: translateY(0);
}

.toast--success { background-color: #28a745; }
.toast--error   { background-color: #dc3545; }
.toast--info    { background-color: #007bff; }
```

Substituir todas as chamadas `alert(...)` por `showToast(...)`.

---

### 3.3 CSS moderno com variáveis customizadas

Atualmente as cores estão espalhadas e repetidas pelo CSS. Usar CSS Custom
Properties (variáveis) centraliza o design e facilita temas (ex: modo escuro).

```css
:root {
    --color-primary: #4CAF50;
    --color-primary-dark: #398439;
    --color-primary-light: #d4edda;
    --color-accent: #007bff;
    --color-accent-dark: #0056b3;
    --color-danger: #dc3545;
    --color-warning: #ffc107;
    --color-muted: #6c757d;
    --color-bg: #f4f7f6;
    --color-surface: #ffffff;
    --color-text: #333333;
    --color-text-light: #555555;
    --radius: 8px;
    --shadow: 0 2px 10px rgba(0, 0, 0, 0.1);
    --transition: 0.3s ease;
}

/* Tema escuro */
@media (prefers-color-scheme: dark) {
    :root {
        --color-bg: #1a1a2e;
        --color-surface: #16213e;
        --color-text: #e0e0e0;
        --color-text-light: #b0b0b0;
        --shadow: 0 2px 10px rgba(0, 0, 0, 0.4);
    }
}
```

Depois, usar as variáveis no lugar dos valores hardcoded:

```css
body {
    background-color: var(--color-bg);
    color: var(--color-text);
}

header {
    background-color: var(--color-primary);
}

.nav-btn.active {
    background-color: var(--color-primary-dark);
}
```

---

### 3.4 Acessibilidade (a11y)

Melhorias prioritárias:

1. **Modais**: Usar o elemento nativo `<dialog>` ao invés de `<div class="modal">`.
   Ele gerencia foco e Escape automaticamente.

```html
<dialog id="edit-dialog">
    <form method="dialog">
        <!-- conteúdo do modal -->
    </form>
</dialog>
```

```javascript
const dialog = document.getElementById('edit-dialog');
dialog.showModal();  // abre
dialog.close();      // fecha
```

2. **Navegação por teclado**: Os dias do calendário são `<div>`, inacessíveis
   via Tab. Trocar por `<button>` ou adicionar `role="button"` e `tabindex="0"`.

3. **ARIA labels**: Adicionar `aria-label` aos botões de navegação do calendário:

```html
<button id="prev-month" aria-label="Mês anterior">&lt;</button>
<button id="next-month" aria-label="Próximo mês">&gt;</button>
```

4. **Live regions**: Anunciar mudanças dinâmicas para leitores de tela:

```html
<div id="daily-events" aria-live="polite"></div>
```

---

### 3.5 Considerar um framework de frontend

Se o projeto crescer significativamente (múltiplas páginas, autenticação,
estado complexo), considere migrar o frontend para um framework:

| Framework | Vantagem principal                     | Quando usar                        |
|-----------|----------------------------------------|------------------------------------|
| React     | Ecossistema enorme, mercado amplo      | Apps complexas, equipes grandes    |
| Vue.js    | Curva de aprendizado suave             | Migração gradual, projetos médios  |
| Svelte    | Sem runtime, bundle mínimo             | Performance crítica, apps simples  |

Para este projeto, **Vue.js** seria a transição mais natural por permitir
adoção incremental — você pode usar Vue em apenas parte da página.

---

## 4. Ferramentas e qualidade de código

### 4.1 Testes automatizados

```bash
npm install -D vitest supertest
```

**Testes da API (integração):**

```javascript
// tests/events.test.js
import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import app from '../src/app.js';

describe('API de Eventos', () => {
    let createdId;

    it('POST /api/events — cria evento', async () => {
        const res = await request(app)
            .post('/api/events')
            .send({
                title: 'Teste',
                date: '2026-03-15',
                time: '10:00',
                category: 'trabalho',
            });

        expect(res.status).toBe(201);
        expect(res.body).toHaveProperty('id');
        createdId = res.body.id;
    });

    it('GET /api/events — lista eventos', async () => {
        const res = await request(app).get('/api/events');
        expect(res.status).toBe(200);
        expect(Array.isArray(res.body)).toBe(true);
    });

    it('PUT /api/events/:id — atualiza evento', async () => {
        const res = await request(app)
            .put(`/api/events/${createdId}`)
            .send({
                title: 'Atualizado',
                date: '2026-03-16',
                time: '11:00',
                category: 'pessoal',
            });

        expect(res.status).toBe(200);
        expect(res.body.title).toBe('Atualizado');
    });

    it('DELETE /api/events/:id — exclui evento', async () => {
        const res = await request(app).delete(`/api/events/${createdId}`);
        expect(res.status).toBe(200);
    });

    it('POST /api/events — rejeita dados inválidos', async () => {
        const res = await request(app)
            .post('/api/events')
            .send({ title: '' });

        expect(res.status).toBe(400);
    });
});
```

Adicionar script ao `package.json`:

```json
{
    "scripts": {
        "test": "vitest run",
        "test:watch": "vitest"
    }
}
```

Para que o `supertest` funcione, separar a criação do app do `listen`:

```javascript
// src/app.js — exporta o app sem iniciar
import express from 'express';
const app = express();
// ... middlewares e rotas
export default app;

// server.js — apenas inicia
import app from './src/app.js';
app.listen(process.env.PORT || 3000);
```

---

### 4.2 Linting e formatação

```bash
npm install -D eslint prettier eslint-config-prettier
```

Configuração mínima `eslint.config.js`:

```javascript
import js from '@eslint/js';

export default [
    js.configs.recommended,
    {
        languageOptions: { ecmaVersion: 2024, sourceType: 'module' },
        rules: {
            'no-unused-vars': 'warn',
            'no-console': ['warn', { allow: ['error'] }],
        },
    },
];
```

Scripts:

```json
{
    "scripts": {
        "lint": "eslint src/",
        "format": "prettier --write ."
    }
}
```

---

### 4.3 Docker

Containerizar o projeto para facilitar deploy e garantir ambiente consistente.

```dockerfile
FROM node:22-alpine

WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev

COPY . .

EXPOSE 3000

CMD ["node", "server.js"]
```

```yaml
# docker-compose.yml
services:
  app:
    build: .
    ports:
      - "3000:3000"
    volumes:
      - ./data:/app/data
    environment:
      - NODE_ENV=production
```

---

### 4.4 CI/CD

Exemplo de GitHub Actions (`.github/workflows/ci.yml`):

```yaml
name: CI

on: [push, pull_request]

jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - run: npm ci
      - run: npm run lint
      - run: npm test
```

---

## 5. Estrutura de pastas proposta

```
event_organizer/
├── .env.example
├── .gitignore
├── Dockerfile
├── docker-compose.yml
├── eslint.config.js
├── package.json
├── server.js                      ← Ponto de entrada (apenas app.listen)
├── src/
│   ├── app.js                     ← Configuração do Express
│   ├── config/
│   │   └── database.js            ← Conexão SQLite
│   ├── controllers/
│   │   └── eventController.js
│   ├── middlewares/
│   │   └── errorHandler.js
│   ├── repositories/
│   │   └── eventRepository.js
│   ├── routes/
│   │   └── events.js
│   ├── schemas/
│   │   └── eventSchema.js
│   └── services/
│       └── eventService.js
├── public/
│   ├── index.html
│   ├── css/
│   │   └── style.css
│   └── js/
│       └── script.js
├── data/                          ← Dados (git-ignorado)
│   └── events.db
└── tests/
    ├── events.test.js
    └── setup.js
```

---

## 6. Ordem de execução recomendada

A refatoração deve ser feita de forma incremental. Cada etapa entrega valor
sem quebrar o que já funciona.

| Fase | Etapas                                         | Prioridade | Impacto     |
|------|-------------------------------------------------|------------|-------------|
| 1    | Linting + Prettier + `.gitignore`               | Alta       | Qualidade   |
| 2    | Variáveis de ambiente (`.env`)                  | Alta       | Segurança   |
| 3    | Async file I/O + middleware de erros             | Alta       | Estabilidade|
| 4    | Migrar para ES Modules                           | Média      | Modernidade |
| 5    | Validação com Zod                                | Média      | Robustez    |
| 6    | Separação em camadas (Controller/Service/Repo)   | Média      | Manutenção  |
| 7    | Substituir JSON por SQLite                       | Média      | Escalabilidade |
| 8    | Testes automatizados (Vitest + Supertest)        | Alta       | Confiança   |
| 9    | Frontend: eliminar XSS, remover `alert()`       | Alta       | Segurança/UX|
| 10   | Frontend: CSS variables + acessibilidade         | Baixa      | UX/a11y     |
| 11   | Docker + CI/CD                                   | Baixa      | DevOps      |

> **Dica**: Faça commits pequenos e frequentes. Cada fase deve ser um PR
> independente, com testes passando antes do merge.
