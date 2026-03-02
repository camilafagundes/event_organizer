const API_URL = '/api/events';

class EventManager {
    constructor() {
        this.events = [];
        this.currentDate = new Date();
        this.selectedDate = null;
        this.editingEventId = null;

        this.init();
    }

    async init() {
        this.bindEvents();
        await this.loadEvents();
        this.showCalendar();
        this.updateCalendar();
    }

    bindEvents() {
        document.getElementById('btn-calendar').addEventListener('click', () => this.showSection('calendar'));
        document.getElementById('btn-new-event').addEventListener('click', () => this.showSection('new-event'));

        document.getElementById('prev-month').addEventListener('click', () => this.changeMonth(-1));
        document.getElementById('next-month').addEventListener('click', () => this.changeMonth(1));

        document.getElementById('event-form').addEventListener('submit', (e) => this.handleEventSubmit(e));
        document.getElementById('cancel-event').addEventListener('click', () => this.cancelEvent());

        document.getElementById('edit-event-form').addEventListener('submit', (e) => this.handleEditSubmit(e));
        document.getElementById('delete-event').addEventListener('click', () => this.showDeleteConfirmation());
        document.querySelector('.cancel-edit').addEventListener('click', () => this.closeEditModal());
        document.querySelector('.close').addEventListener('click', () => this.closeEditModal());

        document.getElementById('confirm-delete').addEventListener('click', () => this.deleteEvent());
        document.getElementById('cancel-delete').addEventListener('click', () => this.closeConfirmModal());

        window.addEventListener('click', (e) => {
            if (e.target.classList.contains('modal')) {
                this.closeModals();
            }
        });
    }

    showSection(section) {
        document.querySelectorAll('.section').forEach(s => s.classList.remove('active'));
        document.querySelectorAll('.nav-btn').forEach(btn => btn.classList.remove('active'));

        document.getElementById(`${section}-section`).classList.add('active');
        document.getElementById(`btn-${section}`).classList.add('active');

        if (section === 'calendar') {
            this.updateCalendar();
        }
    }

    changeMonth(direction) {
        this.currentDate.setMonth(this.currentDate.getMonth() + direction);
        this.updateCalendar();
    }

    updateCalendar() {
        const monthNames = [
            'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
            'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
        ];
        const dayNames = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

        document.getElementById('current-month').textContent =
            `${monthNames[this.currentDate.getMonth()]} ${this.currentDate.getFullYear()}`;

        const calendarGrid = document.getElementById('calendar-grid');
        calendarGrid.innerHTML = '';

        dayNames.forEach(day => {
            const dayElement = document.createElement('div');
            dayElement.className = 'day-name';
            dayElement.textContent = day;
            calendarGrid.appendChild(dayElement);
        });

        const firstDay = new Date(this.currentDate.getFullYear(), this.currentDate.getMonth(), 1);
        const startDate = new Date(firstDay);
        startDate.setDate(startDate.getDate() - firstDay.getDay());

        for (let i = 0; i < 42; i++) {
            const date = new Date(startDate);
            date.setDate(startDate.getDate() + i);

            const dayElement = document.createElement('div');
            dayElement.className = 'day';
            dayElement.textContent = date.getDate();

            if (date.getMonth() === this.currentDate.getMonth()) {
                dayElement.classList.add('current-month');
            }

            const dateStr = this.formatDate(date);
            const dayEvents = this.events.filter(event => event.date === dateStr);
            if (dayEvents.length > 0) {
                dayElement.classList.add('has-event');
            }

            dayElement.addEventListener('click', () => this.selectDate(date));
            calendarGrid.appendChild(dayElement);
        }

        if (this.selectedDate) {
            this.updateDailyEvents();
        }
    }

    selectDate(date) {
        document.querySelectorAll('.day.selected').forEach(day => day.classList.remove('selected'));

        const dateStr = this.formatDate(date);
        this.selectedDate = date;

        const dayElements = document.querySelectorAll('.day');
        dayElements.forEach(dayElement => {
            const elementDate = new Date(date.getFullYear(), date.getMonth(), parseInt(dayElement.textContent));
            if (this.formatDate(elementDate) === dateStr && dayElement.classList.contains('current-month')) {
                dayElement.classList.add('selected');
            }
        });

        this.updateDailyEvents();
    }

    updateDailyEvents() {
        const dailyEventsContainer = document.getElementById('daily-events');

        if (!this.selectedDate) {
            dailyEventsContainer.innerHTML = '<p>Selecione um dia para ver os eventos.</p>';
            return;
        }

        const dateStr = this.formatDate(this.selectedDate);
        const dayEvents = this.events.filter(event => event.date === dateStr);

        if (dayEvents.length === 0) {
            dailyEventsContainer.innerHTML = '<p>Nenhum evento neste dia.</p>';
            return;
        }

        dayEvents.sort((a, b) => a.time.localeCompare(b.time));

        dailyEventsContainer.innerHTML = dayEvents.map(event => `
            <div class="event-item">
                <div>
                    <h4>${event.title}</h4>
                    <p><strong>Horário:</strong> ${event.time}</p>
                    ${event.location ? `<p><strong>Local:</strong> ${event.location}</p>` : ''}
                    ${event.description ? `<p><strong>Descrição:</strong> ${event.description}</p>` : ''}
                    <p><strong>Categoria:</strong> ${this.getCategoryName(event.category)}</p>
                </div>
                <div class="event-actions">
                    <button onclick="eventManager.editEvent('${event.id}')">Editar</button>
                </div>
            </div>
        `).join('');
    }

    async handleEventSubmit(e) {
        e.preventDefault();

        const formData = new FormData(e.target);
        const eventData = {
            title: formData.get('title'),
            date: formData.get('date'),
            time: formData.get('time'),
            location: formData.get('location') || '',
            description: formData.get('description') || '',
            category: formData.get('category')
        };

        if (!eventData.title || !eventData.date || !eventData.time) {
            alert('Por favor, preencha todos os campos obrigatórios.');
            return;
        }

        const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
        if (!dateRegex.test(eventData.date)) {
            alert('Por favor, insira uma data válida no formato AAAA-MM-DD.');
            return;
        }

        try {
            const response = await fetch(API_URL, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(eventData)
            });

            if (!response.ok) {
                const error = await response.json();
                throw new Error(error.error || 'Erro ao criar evento');
            }

            await this.loadEvents();
            this.updateCalendar();
            e.target.reset();
            this.showSection('calendar');
            alert('Evento criado com sucesso!');
        } catch (error) {
            alert(error.message);
        }
    }

    editEvent(eventId) {
        const event = this.events.find(e => e.id === eventId);
        if (!event) return;

        this.editingEventId = eventId;

        document.getElementById('edit-event-id').value = event.id;
        document.getElementById('edit-event-title').value = event.title;
        document.getElementById('edit-event-date').value = event.date;
        document.getElementById('edit-event-time').value = event.time;
        document.getElementById('edit-event-location').value = event.location;
        document.getElementById('edit-event-description').value = event.description;
        document.getElementById('edit-event-category').value = event.category;

        document.getElementById('edit-modal').style.display = 'block';
    }

    async handleEditSubmit(e) {
        e.preventDefault();

        const formData = new FormData(e.target);
        const eventId = formData.get('id') || this.editingEventId;

        const eventData = {
            title: formData.get('title'),
            date: formData.get('date'),
            time: formData.get('time'),
            location: formData.get('location') || '',
            description: formData.get('description') || '',
            category: formData.get('category')
        };

        try {
            const response = await fetch(`${API_URL}/${eventId}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(eventData)
            });

            if (!response.ok) {
                const error = await response.json();
                throw new Error(error.error || 'Erro ao atualizar evento');
            }

            await this.loadEvents();
            this.updateCalendar();
            this.updateDailyEvents();
            this.closeEditModal();
            alert('Evento atualizado com sucesso!');
        } catch (error) {
            alert(error.message);
        }
    }

    showDeleteConfirmation() {
        document.getElementById('confirm-modal').style.display = 'block';
    }

    async deleteEvent() {
        if (!this.editingEventId) return;

        try {
            const response = await fetch(`${API_URL}/${this.editingEventId}`, {
                method: 'DELETE'
            });

            if (!response.ok) {
                const error = await response.json();
                throw new Error(error.error || 'Erro ao excluir evento');
            }

            await this.loadEvents();
            this.updateCalendar();
            this.updateDailyEvents();
            this.closeModals();
            alert('Evento excluído com sucesso!');
        } catch (error) {
            alert(error.message);
        }
    }

    cancelEvent() {
        document.getElementById('event-form').reset();
        this.showSection('calendar');
    }

    closeEditModal() {
        document.getElementById('edit-modal').style.display = 'none';
        this.editingEventId = null;
    }

    closeConfirmModal() {
        document.getElementById('confirm-modal').style.display = 'none';
    }

    closeModals() {
        this.closeEditModal();
        this.closeConfirmModal();
    }

    showCalendar() {
        this.showSection('calendar');
    }

    formatDate(date) {
        return date.toISOString().split('T')[0];
    }

    getCategoryName(category) {
        const categories = {
            'trabalho': 'Trabalho',
            'pessoal': 'Pessoal',
            'estudo': 'Estudo',
            'lazer': 'Lazer',
            'saude': 'Saúde',
            'outros': 'Outros'
        };
        return categories[category] || category;
    }

    async loadEvents() {
        try {
            const response = await fetch(API_URL);
            if (!response.ok) throw new Error('Erro ao carregar eventos');
            this.events = await response.json();
        } catch (error) {
            console.error('Erro ao carregar eventos:', error);
            this.events = [];
        }
    }
}

let eventManager;

document.addEventListener('DOMContentLoaded', function () {
    eventManager = new EventManager();
});

function editEvent(eventId) {
    eventManager.editEvent(eventId);
}
