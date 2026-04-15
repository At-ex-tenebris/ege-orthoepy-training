import { db } from './firebase-config.js';
import { collection, getDocs, query, orderBy } from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js';

let allWords = [];
let filteredWords = [];
let currentLetter = 'all';
let currentPOS = 'all';

// Загрузка всех слов из Firestore
async function loadDictionary() {
    try {
        const wordsRef = collection(db, 'dictionary');
        const q = query(wordsRef, orderBy('word', 'asc'));
        const querySnapshot = await getDocs(q);
        
        allWords = [];
        querySnapshot.forEach((doc) => {
            allWords.push({
                id: doc.id,
                ...doc.data()
            });
        });
        
        filteredWords = [...allWords];
        updateDisplay();
        updateStats();
        
    } catch (error) {
        console.error('Ошибка загрузки справочника:', error);
        showError('Не удалось загрузить справочник');
    }
}

// Отображение слов
function displayWords(words) {
    const container = document.getElementById('wordsContainer');
    
    if (words.length === 0) {
        container.innerHTML = `
            <div class="empty-state">
                <i class="bi bi-search"></i>
                <h4>Слова не найдены</h4>
                <p>Попробуйте изменить фильтры или поисковый запрос</p>
            </div>
        `;
        return;
    }
    
    container.innerHTML = words.map(word => {
        const posClass = `pos-${word.partOfSpeech}`;
        const posNames = {
            noun: 'Существительное',
            verb: 'Глагол',
            adjective: 'Прилагательное',
            adverb: 'Наречие',
            other: 'Прочее'
        };
        
        // Визуальное выделение ударной буквы
        const wordDisplay = highlightStress(word.wordWithStress);
        
        // Примеры использования
        const examplesHTML = word.examples && word.examples.length > 0 ? `
            <div class="word-examples">
                <div class="word-examples-title">
                    <i class="bi bi-chat-quote"></i> Примеры:
                </div>
                ${word.examples.map(ex => `<span class="example-item">${ex}</span>`).join('')}
            </div>
        ` : '';
        
        return `
            <div class="word-card" data-word="${word.word.toLowerCase()}">
                <div class="word-card-header">
                    <div class="word-display">${wordDisplay}</div>
                    <span class="pos-badge ${posClass}">
                        ${posNames[word.partOfSpeech] || 'Прочее'}
                    </span>
                </div>
                <div class="word-definition">${word.definition || 'Определение отсутствует'}</div>
                ${examplesHTML}
            </div>
        `;
    }).join('');
}

// Выделение ударной буквы
function highlightStress(word) {
    let result = '';
    for (let i = 0; i < word.length; i++) {
        const char = word[i];
        if (char === char.toUpperCase() && char !== char.toLowerCase()) {
            result += `<span class="stressed-letter">${char}</span>`;
        } else {
            result += char;
        }
    }
    return result;
}

// Фильтрация по поиску
function filterBySearch(searchTerm) {
    if (!searchTerm) {
        filteredWords = [...allWords];
    } else {
        const term = searchTerm.toLowerCase();
        filteredWords = allWords.filter(word => 
            word.word.toLowerCase().includes(term) ||
            (word.definition && word.definition.toLowerCase().includes(term))
        );
    }
    applyFilters();
}

// Фильтрация по букве
function filterByLetter(letter) {
    currentLetter = letter;
    applyFilters();
}

// Фильтрация по части речи
function filterByPOS(pos) {
    currentPOS = pos;
    applyFilters();
}

// Применение всех фильтров
function applyFilters() {
    let result = [...filteredWords];
    
    // Фильтр по букве
    if (currentLetter !== 'all') {
        result = result.filter(word => 
            word.word.toUpperCase().startsWith(currentLetter)
        );
    }
    
    // Фильтр по части речи
    if (currentPOS !== 'all') {
        result = result.filter(word => word.partOfSpeech === currentPOS);
    }
    
    displayWords(result);
    document.getElementById('displayedWords').textContent = result.length;
}

// Сортировка
function sortWords(order) {
    filteredWords.sort((a, b) => {
        if (order === 'asc') {
            return a.word.localeCompare(b.word, 'ru');
        } else {
            return b.word.localeCompare(a.word, 'ru');
        }
    });
    applyFilters();
}

// Обновление статистики
function updateStats() {
    document.getElementById('totalWords').textContent = allWords.length;
    document.getElementById('displayedWords').textContent = filteredWords.length;
}

// Начальная отрисовка
function updateDisplay() {
    displayWords(filteredWords);
}

// Показ ошибки
function showError(message) {
    const container = document.getElementById('wordsContainer');
    container.innerHTML = `
        <div class="empty-state">
            <i class="bi bi-exclamation-triangle text-danger"></i>
            <h4>Ошибка загрузки</h4>
            <p>${message}</p>
        </div>
    `;
}

// Инициализация
document.addEventListener('DOMContentLoaded', () => {
    loadDictionary();
    
    // Поиск
    const searchInput = document.getElementById('searchInput');
    searchInput.addEventListener('input', (e) => {
        filterBySearch(e.target.value);
    });
    
    // Очистка поиска
    document.getElementById('clearSearch').addEventListener('click', () => {
        searchInput.value = '';
        filterBySearch('');
    });
    
    // Алфавитный указатель
    document.querySelectorAll('.alphabet-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.alphabet-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            filterByLetter(btn.dataset.letter);
        });
    });
    
    // Фильтр по части речи
    document.getElementById('posFilter').addEventListener('change', (e) => {
        filterByPOS(e.target.value);
    });
    
    // Сортировка
    document.getElementById('sortOrder').addEventListener('change', (e) => {
        sortWords(e.target.value);
    });
});
