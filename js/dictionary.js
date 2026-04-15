import { db } from './firebase-config.js';
import { collection, getDocs, query, orderBy } from
    'https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js';

let allWords = [];
let filteredWords = [];
let currentLetter = 'all';
let currentPOS = 'all';

const VOWELS = ['а', 'е', 'ё', 'и', 'о', 'у', 'ы', 'э', 'ю', 'я'];

const POS_NAMES = {
    noun:       'Существительное',
    verb:       'Глагол',
    adjective:  'Прилагательное',
    participle: 'Причастие',
    adverb:     'Наречие',
    other:      'Прочее'
};

const POS_CLASS = {
    noun:       'pos-noun',
    verb:       'pos-verb',
    adjective:  'pos-adjective',
    participle: 'pos-participle',
    adverb:     'pos-adverb',
    other:      'pos-other'
};

async function loadDictionary() {
    try {
        const wordsRef = collection(db, 'dictionary');
        const q = query(wordsRef, orderBy('word', 'asc'));
        const querySnapshot = await getDocs(q);

        allWords = [];
        querySnapshot.forEach((doc) => {
            allWords.push({ id: doc.id, ...doc.data() });
        });

        filteredWords = [...allWords];
        updateDisplay();
        updateStats();
    } catch (error) {
        console.error('Ошибка загрузки справочника:', error);
        showError('Не удалось загрузить справочник');
    }
}

// Выделяет ударную букву в wordWithStress (заглавная гласная → span)
function highlightStress(wordWithStress) {
    if (!wordWithStress) return '';
    return wordWithStress.split('').map(ch => {
        if (/[АЕЁИОУЫЭЮЯ]/.test(ch)) {
            return `<span class="stressed-letter">${ch}</span>`;
        }
        return ch;
    }).join('');
}

// Строит отображение слова из word + stressPosition
// stressPosition — номер ударного слога (1-based)
function buildWordDisplay(word, wordWithStress) {
    if (!word) return '';
    if (!wordWithStress) return word.toLowerCase();

    // Находим индекс заглавной гласной в wordWithStress
    let stressCharIdx = -1;
    for (let i = 0; i < wordWithStress.length; i++) {
        if (/[АЕЁИОУЫЭЮЯ]/.test(wordWithStress[i])) {
            stressCharIdx = i;
            break;
        }
    }

    if (stressCharIdx === -1) return word.toLowerCase();

    // Выделяем ту же позицию в строчном слове
    const lower = word.toLowerCase();
    return lower.split('').map((ch, i) => {
        if (i === stressCharIdx) {
            return `<span class="stressed-letter">${ch.toUpperCase()}</span>`;
        }
        return ch;
    }).join('');
}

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
        const posClass = POS_CLASS[word.partOfSpeech] || 'pos-other';
        const posName  = POS_NAMES[word.partOfSpeech] || 'Прочее';

        // Основное слово: используем word + stressPosition
        const wordDisplay = buildWordDisplay(word.word, word.wordWithStress);

        // Рифма
        const rhymeHTML = word.rhyme && word.rhyme.trim() !== '' ? `
            <div class="word-rhyme">
                <i class="bi bi-music-note-beamed"></i>
                <span>${word.rhyme.toLowerCase()}</span>
            </div>
        ` : '';

        // Примеры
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
                    <div>
                        <div class="word-display">${wordDisplay}</div>
                        <span class="pos-badge ${posClass}">${posName}</span>
                    </div>
                </div>
                <div class="word-definition">${word.definition || 'Определение отсутствует'}</div>
                ${rhymeHTML}
                ${examplesHTML}
            </div>
        `;
    }).join('');
}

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

function filterByLetter(letter) {
    currentLetter = letter;
    applyFilters();
}

function filterByPOS(pos) {
    currentPOS = pos;
    applyFilters();
}

function applyFilters() {
    let result = [...filteredWords];

    if (currentLetter !== 'all') {
        result = result.filter(word =>
            word.word.toUpperCase().startsWith(currentLetter)
        );
    }

    if (currentPOS !== 'all') {
        result = result.filter(word => word.partOfSpeech === currentPOS);
    }

    displayWords(result);
    document.getElementById('displayedWords').textContent = result.length;
}

function sortWords(order) {
    filteredWords.sort((a, b) => {
        if (order === 'asc') return a.word.localeCompare(b.word, 'ru');
        return b.word.localeCompare(a.word, 'ru');
    });
    applyFilters();
}

function updateStats() {
    document.getElementById('totalWords').textContent = allWords.length;
    document.getElementById('displayedWords').textContent = filteredWords.length;
}

function updateDisplay() {
    displayWords(filteredWords);
}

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

document.addEventListener('DOMContentLoaded', () => {
    loadDictionary();

    const searchInput = document.getElementById('searchInput');
    searchInput.addEventListener('input', (e) => filterBySearch(e.target.value));

    document.getElementById('clearSearch').addEventListener('click', () => {
        searchInput.value = '';
        filterBySearch('');
    });

    document.querySelectorAll('.alphabet-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.alphabet-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            filterByLetter(btn.dataset.letter);
        });
    });

    document.getElementById('posFilter').addEventListener('change', (e) => filterByPOS(e.target.value));
    document.getElementById('sortOrder').addEventListener('change', (e) => sortWords(e.target.value));
});