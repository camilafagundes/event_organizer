const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const router = express.Router();
const DATA_FILE = path.join(__dirname, '..', 'data', 'events.json');

function ensureDataDir() {
    const dir = path.dirname(DATA_FILE);
    if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
    }
}

function readEvents() {
    ensureDataDir();
    if (!fs.existsSync(DATA_FILE)) {
        fs.writeFileSync(DATA_FILE, JSON.stringify([], null, 2));
        return [];
    }
    const data = fs.readFileSync(DATA_FILE, 'utf-8');
    return JSON.parse(data);
}

function writeEvents(events) {
    ensureDataDir();
    fs.writeFileSync(DATA_FILE, JSON.stringify(events, null, 2));
}

function generateId() {
    return crypto.randomBytes(12).toString('hex');
}

// GET /api/events - Listar todos os eventos
router.get('/', (req, res) => {
    try {
        const events = readEvents();
        res.json(events);
    } catch (error) {
        res.status(500).json({ error: 'Erro ao buscar eventos' });
    }
});

// GET /api/events/:id - Buscar evento por ID
router.get('/:id', (req, res) => {
    try {
        const events = readEvents();
        const event = events.find(e => e.id === req.params.id);
        if (!event) {
            return res.status(404).json({ error: 'Evento não encontrado' });
        }
        res.json(event);
    } catch (error) {
        res.status(500).json({ error: 'Erro ao buscar evento' });
    }
});

// POST /api/events - Criar novo evento
router.post('/', (req, res) => {
    try {
        const { title, date, time, location, description, category } = req.body;

        if (!title || !date || !time) {
            return res.status(400).json({ error: 'Título, data e horário são obrigatórios' });
        }

        const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
        if (!dateRegex.test(date)) {
            return res.status(400).json({ error: 'Formato de data inválido. Use AAAA-MM-DD' });
        }

        const newEvent = {
            id: generateId(),
            title,
            date,
            time,
            location: location || '',
            description: description || '',
            category: category || 'outros'
        };

        const events = readEvents();
        events.push(newEvent);
        writeEvents(events);

        res.status(201).json(newEvent);
    } catch (error) {
        res.status(500).json({ error: 'Erro ao criar evento' });
    }
});

// PUT /api/events/:id - Atualizar evento
router.put('/:id', (req, res) => {
    try {
        const events = readEvents();
        const index = events.findIndex(e => e.id === req.params.id);

        if (index === -1) {
            return res.status(404).json({ error: 'Evento não encontrado' });
        }

        const { title, date, time, location, description, category } = req.body;

        if (!title || !date || !time) {
            return res.status(400).json({ error: 'Título, data e horário são obrigatórios' });
        }

        events[index] = {
            id: req.params.id,
            title,
            date,
            time,
            location: location || '',
            description: description || '',
            category: category || 'outros'
        };

        writeEvents(events);
        res.json(events[index]);
    } catch (error) {
        res.status(500).json({ error: 'Erro ao atualizar evento' });
    }
});

// DELETE /api/events/:id - Excluir evento
router.delete('/:id', (req, res) => {
    try {
        const events = readEvents();
        const index = events.findIndex(e => e.id === req.params.id);

        if (index === -1) {
            return res.status(404).json({ error: 'Evento não encontrado' });
        }

        events.splice(index, 1);
        writeEvents(events);
        res.json({ message: 'Evento excluído com sucesso' });
    } catch (error) {
        res.status(500).json({ error: 'Erro ao excluir evento' });
    }
});

module.exports = router;
