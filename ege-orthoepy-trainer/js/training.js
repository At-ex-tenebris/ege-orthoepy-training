import { auth, db } from './firebase-config.js';
import { onAuthStateChanged } from
    'https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js';
import {
    doc, getDoc, updateDoc, arrayUnion, increment
} from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js';
import {
    collection, query, where, getDocs
} from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js';

// ================================================================
// КОНСТАНТЫ
// ================================================================

const POS_NAMES = {
    noun: 'Существительные',
    verb: 'Глаголы',
    adjective: 'Прилагательные',
    participle: 'Причастия',
    adverb: 'Наречия'
};

// ================================================================
// СОСТОЯНИЕ
// ================================================================

let currentUser = null;
let currentUserData = null;
let currentPOS = 'noun';

let allWords = [];
let wordsForTraining = [];
let currentWordIndex = 0;
let currentWord = null;

let correctAnswers = 0;
let sessionMistakes = [];

let globalErrorCloud = {};
let markedWords = {};

let startTime = null;
let timerInterval = null;

let currentMode = null;
let resultsModalInstance = null;
let answerLocked = false;

// ================================================================
// ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ
// ================================================================

function getURLParam(name) {
    return new URLSearchParams(window.location.search).get(name);
}

const VOWELS = ['а', 'е', 'ё', 'и', 'о', 'у', 'ы', 'э', 'ю', 'я'];

function getVowelPositions(word) {
    const low = word.toLowerCase();
    const pos = [];
    for (let i = 0; i < low.length; i++) {
        if (VOWELS.includes(low[i])) pos.push(i);
    }
    return pos;
}

/**
 * Находит индекс ударной буквы (заглавной гласной) в wordWithStress.
 * Например: "диспансЕр" → индекс буквы Е
 */
function getStressIndex(wordWithStress) {
    for (let i = 0; i < wordWithStress.length; i++) {
        if (/[АЕЁИОУЫЭЮЯ]/.test(wordWithStress[i])) {
            return i;
        }
    }
    return -1;
}

/**
 * Оборачивает ударную заглавную гласную в span.stressed-letter.
 * Остальные символы выводятся как есть.
 */
function highlightStress(wordWithStress) {
    if (!wordWithStress) return '';
    return wordWithStress.split('').map(ch => {
        if (/[АЕЁИОУЫЭЮЯ]/.test(ch)) {
            return `<span class="stressed-letter">${ch}</span>`;
        }
        return ch;
    }).join('');
}

/**
 * Преобразует строку рифмы: всё в нижний регистр,
 * заглавные гласные оборачиваем в <span class="rhyme-stress">.
 * Пример входа: "Посетить извольте, сЭр, для проверки диспансЕр"
 * Выход: "посетить извольте, с<span class='rhyme-stress'>э</span>р, ..."
 */
function formatRhyme(rhymeStr) {
    if (!rhymeStr) return '';
    return rhymeStr.toLowerCase();
}

function formatTime(seconds) {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function shuffle(arr) {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
}

function el(id) {
    return document.getElementById(id);
}

// ================================================================
// ИНИЦИАЛИЗАЦИЯ
// ================================================================

document.addEventListener('DOMContentLoaded', () => {
    currentPOS = getURLParam('pos') || 'noun';
    el('trainingTitle').textContent =
        `Тренировка: ${POS_NAMES[currentPOS] || currentPOS}`;

    onAuthStateChanged(auth, async (user) => {
        if (!user) {
            window.location.href = '../../index.html';
            return;
        }
        currentUser = user;

        try {
            const userDoc = await getDoc(doc(db, 'users', user.uid));
            if (!userDoc.exists()) {
                window.location.href = '../../index.html';
                return;
            }
            currentUserData = userDoc.data();
            globalErrorCloud = currentUserData.errorCloud || {};
            markedWords = currentUserData.markedWords || {};

            el('userName').textContent = currentUserData.name || '';

            await loadAllWords();

            renderWordbook('all');
            renderErrorCloud();
            updateErrorsBadge();
            updateMistakesReviewCard();

        } catch (err) {
            console.error('Ошибка инициализации:', err);
        }
    });

    // Кнопка "Следующее слово" — единственный обработчик
    el('nextWordBtn').addEventListener('click', () => {
        currentWordIndex++;
        showNextWord();
    });

    // Кнопка "Продолжить / Ещё раз"
    el('retryBtn').addEventListener('click', () => {
        if (resultsModalInstance) resultsModalInstance.hide();
        setTimeout(() => window.location.reload(), 300);
    });
});

// ================================================================
// ЗАГРУЗКА СЛОВ ИЗ FIREBASE
// ================================================================

async function loadAllWords() {
    try {
        const dictRef = collection(db, 'dictionary');
        const q = query(dictRef, where('partOfSpeech', '==', currentPOS));
        const snap = await getDocs(q);

        allWords = [];
        snap.forEach(docSnap => {
            const data = docSnap.data();
            if (!data.word || !data.wordWithStress) return;

            allWords.push({
                id: docSnap.id,
                word: data.word,
                wordWithStress: data.wordWithStress,
                definition: data.definition || '',
                examples: data.examples || [],
                rhyme: data.rhyme || null,  // поле рифмы
                stressPosition: data.stressPosition || null,
                partOfSpeech: data.partOfSpeech,
                forms: data.forms || null
            });
        });

        console.log(`Загружено слов [${currentPOS}]: ${allWords.length}`);

        if (allWords.length === 0) {
            alert(`Слова для раздела "${POS_NAMES[currentPOS] || currentPOS}" ещё не добавлены в базу.`);
            window.location.href = '../student.html';
        }

    } catch (err) {
        console.error('Ошибка загрузки слов:', err);
        alert('Ошибка загрузки: ' + err.message);
    }
}

// ================================================================
// ВЫБОР РЕЖИМА
// ================================================================

window.selectMode = function (card) {
    if (card.classList.contains('disabled-mode')) return;

    document.querySelectorAll('.mode-card').forEach(c => c.classList.remove('active'));
    card.classList.add('active');
    currentMode = card.dataset.mode;

    const labels = {
        'stress-select': '🎯 Начать: Выбор ударения',
        'context': '📖 Начать: В предложении',
        'word-forms': '🔄 Начать: Формы слова',
        'mistakes-review': '☁️ Проработать ошибки',
        'rhyme-analogy': '🎵 Начать: Рифмы и аналогии',
        'final-test': '📝 Начать итоговый тест'
    };

    const btn = el('startTrainingBtn');
    btn.disabled = false;
    btn.innerHTML = `<i class="bi bi-play-fill"></i> ${labels[currentMode] || 'Начать'}`;
};

function updateMistakesReviewCard() {
    const card = el('modeCardErrors');
    if (!card) return;
    const count = Object.keys(globalErrorCloud).length;
    if (count === 0) {
        card.classList.add('disabled-mode');
        card.querySelector('p').textContent = 'Допустите ошибки, чтобы проработать их';
    } else {
        card.classList.remove('disabled-mode');
        card.querySelector('p').textContent = `${count} слов ждут повторения`;
    }
}

// ================================================================
// ЗАПУСК ТРЕНИРОВКИ
// ================================================================

window.beginTraining = function () {
    if (!currentMode) return;

    const pool = buildWordPool();
    if (pool.length === 0) {
        alert('Нет слов для выбранного режима.');
        return;
    }

    // Количество слов зависит от режима
    const limit = currentMode === 'final-test' ? 20 : 10;
    wordsForTraining = shuffle(pool).slice(0, Math.min(limit, pool.length));

    // Сброс
    currentWordIndex = 0;
    correctAnswers = 0;
    sessionMistakes = [];
    answerLocked = false;

    el('correctCount').textContent = '0';
    el('mistakeCount').textContent = '0';
    el('userScore').textContent = '0';
    el('totalWords').textContent = wordsForTraining.length;
    el('modeBadge').textContent = getModeLabel(currentMode);
    el('trainingProgressBar').style.width = '0%';

    el('modeSelection').style.display = 'none';
    el('trainingZone').style.display = 'block';

    startTime = Date.now();
    startTimer();
    lockSidebar();
    showNextWord();
};

function buildWordPool() {
    if (currentMode === 'mistakes-review') {
        // Берём слова из облака ошибок, ищем полные данные в allWords
        return Object.values(globalErrorCloud)
            .map(e => {
                const full = allWords.find(w => w.id === e.wordId);
                return full || {
                    id: e.wordId,
                    word: e.word,
                    wordWithStress: e.correctAnswer,
                    definition: e.definition || '',
                    examples: e.examples || [],
                    rhyme: e.rhyme || null,
                    partOfSpeech: currentPOS
                };
            })
            .sort((a, b) =>
                (globalErrorCloud[b.id]?.count || 0) -
                (globalErrorCloud[a.id]?.count || 0)
            );
    }
    if (currentMode === 'final-test') {
        const modes = ['stress-select', 'context', 'word-forms', 'rhyme-analogy'];
        effectiveMode = modes[currentWordIndex % modes.length];
    }

    // ← НОВОЕ: для word-forms берём только слова с полем forms
    if (currentMode === 'word-forms') {
        const withForms = allWords.filter(w => w.forms && w.forms.trim() !== '');
        if (withForms.length === 0) {
            alert('Нет слов с формами для этого раздела.');
            return [];
        }
        return withForms;
    }

    return [...allWords];
}

function getModeLabel(mode) {
    const labels = {
        'stress-select': 'Выбор ударения',
        'context': 'В предложении',
        'word-forms': 'Формы слова',
        'mistakes-review': 'Облако ошибок',
        'final-test': 'Итоговый тест'
    };
    return labels[mode] || mode;
}

// ================================================================
// ТАЙМЕР
// ================================================================

function startTimer() {
    clearInterval(timerInterval);
    timerInterval = setInterval(() => {
        const elapsed = Math.floor((Date.now() - startTime) / 1000);
        el('trainingTime').textContent = formatTime(elapsed);
    }, 1000);
}

// ================================================================
// ПОКАЗ СЛЕДУЮЩЕГО СЛОВА
// ================================================================

function showNextWord() {
    if (currentWordIndex >= wordsForTraining.length) {
        finishTraining();
        return;
    }

    currentWord = wordsForTraining[currentWordIndex];
    answerLocked = false;

    // Прогресс-бар
    const progress = ((currentWordIndex + 1) / wordsForTraining.length) * 100;
    el('trainingProgressBar').style.width = progress + '%';
    el('currentWord').textContent = currentWordIndex + 1;

    // Определение
    el('wordDefinition').textContent = currentWord.definition || '';

    // Скрываем feedback и кнопку
    el('feedbackMessage').style.display = 'none';
    el('nextWordBtn').style.display = 'none';

    // Показываем рифму (если есть)
    renderRhymeHint(currentWord);

    // Рендерим задание
    renderTask();
}

// ================================================================
// РИФМА-ПОДСКАЗКА
// ================================================================

function renderRhymeHint(word) {
    const hintBlock = el('rhymeHint');
    const rhymeText = el('rhymeText');

    if (word.rhyme && word.rhyme.trim() !== '') {
        // Форматируем рифму: нижний регистр + выделяем ударные
        rhymeText.innerHTML = formatRhyme(word.rhyme);
        hintBlock.style.display = 'block';
    } else {
        hintBlock.style.display = 'none';
    }
}

// ================================================================
// РЕНДЕР ЗАДАНИЯ
// ================================================================

function renderTask() {
    const content = el('taskContent');
    const badge = el('taskTypeText');

    // В итоговом тесте чередуем типы заданий
    let effectiveMode = currentMode;
    if (currentMode === 'final-test') {
        const modes = ['stress-select', 'context', 'word-forms'];
        effectiveMode = modes[currentWordIndex % modes.length];
    }

    switch (effectiveMode) {
        case 'stress-select':
        case 'mistakes-review':
            badge.textContent = 'Выберите правильное ударение';
            renderStressSelect(content);
            break;
        case 'context':
            badge.textContent = 'Выберите слово с правильным ударением';
            renderContext(content);
            break;
        case 'word-forms':
            badge.textContent = 'Поставьте ударение в форме слова';
            renderWordForms(content);
            break;
        case 'rhyme-analogy':
            // Чередуем подрежимы: рифма / аналогия
            if (currentWord.rhyme) {
                badge.textContent = 'Вставьте слово в рифму';
                renderRhymeTask(content);
            } else {
                badge.textContent = 'Найдите слово с таким же ударением';
                renderAnalogyTask(content);
            }
            break;
        default:
            badge.textContent = 'Выберите правильное ударение';
            renderStressSelect(content);
    }
}

// ----------------------------------------------------------------
// Режим 1: Выбор ударения
// ----------------------------------------------------------------
function renderStressSelect(container) {
    const variants = generateStressVariants(
        currentWord.word,
        currentWord.wordWithStress
    );

    container.innerHTML = `
        <div class="word-display">
            <h1>${currentWord.word}</h1>
        </div>
        <div class="answer-options">
            ${shuffle(variants).map(v => `
                <button class="answer-btn"
                        data-correct="${v.isCorrect}"
                        data-variant="${v.text}">
                    ${highlightStress(v.text)}
                </button>
            `).join('')}
        </div>
    `;

    container.querySelectorAll('.answer-btn').forEach(btn => {
        btn.addEventListener('click', handleAnswer);
    });
}

// ----------------------------------------------------------------
// Режим 2: В предложении
// ----------------------------------------------------------------
function renderContext(container) {
    const correct = currentWord.wordWithStress;
    const wrongVariant = getOneWrongVariant(currentWord.wordWithStress.toLowerCase(), correct);

    // Пример из базы или заглушка
    let exampleText = (currentWord.examples && currentWord.examples.length > 0)
        ? currentWord.examples[0]
        : `Произнесите правильно слово «${currentWord.word}».`;

    // Форма слова без ударения из wordWithStress: "включИт" → "включит"
    const formWithoutStress = correct.toLowerCase();

    // Заменяем форму слова в примере на пропуск
    // Ищем без учёта регистра по формe (не по word, т.к. в примерах уже форма)
    let contextHtml;
    if (exampleText.toLowerCase().includes(formWithoutStress)) {
        // Точное совпадение формы
        const regex = new RegExp(formWithoutStress, 'gi');
        contextHtml = exampleText.replace(regex,
            '<span class="context-gap">___</span>'
        );
    } else {
        // Fallback: ищем по word
        const wordRegex = new RegExp(currentWord.word, 'gi');
        contextHtml = exampleText.replace(wordRegex,
            '<span class="context-gap">___</span>'
        );
    }

    const options = shuffle([
        { text: correct, isCorrect: true },
        { text: wrongVariant, isCorrect: false }
    ]);

    container.innerHTML = `
        <div class="context-display">${contextHtml}</div>
        <p class="text-center text-muted small mb-2">Выберите правильный вариант:</p>
        <div class="context-options">
            ${options.map(v => `
                <button class="context-option"
                        data-correct="${v.isCorrect}"
                        data-variant="${v.text}">
                    ${highlightStress(v.text)}
                </button>
            `).join('')}
        </div>
    `;

    container.querySelectorAll('.context-option').forEach(btn => {
        btn.addEventListener('click', handleAnswer);
    });
}

// ----------------------------------------------------------------
// Режим 3: Формы слова (новая логика через поле forms)
// ----------------------------------------------------------------
function renderWordForms(container) {
    // Проверяем наличие поля forms
    if (!currentWord.forms || currentWord.forms.trim() === '') {
        // У этого слова нет формы — пропускаем, идём дальше
        currentWordIndex++;
        showNextWord();
        return;
    }

    // currentWord.wordWithStress — исходное слово с ударением (нОвости)
    // currentWord.forms          — форма с ударением    (новостЕй)
    const sourceWord = currentWord.wordWithStress;   // нОвости
    const correctForm = currentWord.forms.trim();     // новостЕй

    // Форма без ударения (строчная) — для генерации вариантов
    const formLower = correctForm.toLowerCase();       // новостей

    // Генерируем варианты: переставляем ударение по всем гласным формы
    const variants = generateStressVariants(formLower, correctForm);

    container.innerHTML = `
        <div class="word-form-display">
            <div class="d-flex align-items-center justify-content-center flex-wrap gap-3">

                <!-- Исходное слово по центру (главное) -->
                <div class="text-center">
                    <div class="word-form-source">
                        ${sourceWord.toLowerCase()}
                    </div>
                    <div class="form-description">исходная форма</div>
                </div>

                <div class="word-form-arrow">→</div>

                <!-- Форма: вопрос -->
                <div class="text-center">
                    <div class="word-form-target">?</div>
                    <div class="form-description">${formLower}</div>
                </div>

            </div>
        </div>

        <p class="text-center text-muted small mb-2">
            Выберите правильное ударение для формы слова:
        </p>

        <div class="answer-options">
            ${shuffle(variants).map(v => `
                <button class="answer-btn"
                        data-correct="${v.isCorrect}"
                        data-variant="${v.text}">
                    ${highlightStress(v.text)}
                </button>
            `).join('')}
        </div>
    `;

    container.querySelectorAll('.answer-btn').forEach(btn => {
        btn.addEventListener('click', () => handleAnswerWordForms(btn, correctForm));
    });
}

function handleAnswerWordForms(btn, correctForm) {
    if (answerLocked) return;
    answerLocked = true;

    const isCorrect = (btn.dataset.correct === 'true');
    const userAnswer = btn.dataset.variant;

    // Блокируем все кнопки
    document.querySelectorAll('.answer-btn, .context-option').forEach(b => {
        b.disabled = true;
        b.style.pointerEvents = 'none';
    });

    if (isCorrect) {
        btn.classList.add('correct');
        correctAnswers++;
        el('correctCount').textContent = correctAnswers;
        el('userScore').textContent = correctAnswers * 10;
        showFeedbackWordForms(true, correctForm, currentWord);
    } else {
        btn.classList.add('incorrect');

        // Подсвечиваем правильный вариант
        document.querySelectorAll('.answer-btn').forEach(b => {
            if (b.dataset.correct === 'true') b.classList.add('correct');
        });

        // Сохраняем ошибку — correctAnswer = форма слова
        const mistake = {
            wordId: currentWord.id,
            word: currentWord.word,
            userAnswer,
            correctAnswer: correctForm,          // форма, не исходное слово
            definition: currentWord.definition || '',
            partOfSpeech: currentPOS,
            examples: currentWord.examples || [],
            rhyme: currentWord.rhyme || null,
            timestamp: new Date().toISOString()
        };

        sessionMistakes.push(mistake);
        el('mistakeCount').textContent = sessionMistakes.length;
        addToErrorCloud(mistake);
        showFeedbackWordForms(false, correctForm, currentWord);
    }

    el('nextWordBtn').style.display = 'block';
}

// Обратная связь для режима форм слова
function showFeedbackWordForms(isCorrect, correctForm, word) {
    const feedbackDiv = el('feedbackMessage');
    const iconDiv = el('feedbackIcon');
    const textDiv = el('feedbackText');
    const correctDiv = el('feedbackCorrect');
    const exampleDiv = el('feedbackExample');

    feedbackDiv.className =
        `feedback-message ${isCorrect ? 'correct-feedback' : 'incorrect-feedback'}`;

    iconDiv.textContent = isCorrect ? '✅' : '❌';
    textDiv.textContent = isCorrect ? 'Правильно!' : 'Неверно!';

    if (!isCorrect) {
        // Показываем: исходное слово → правильная форма
        correctDiv.innerHTML =
            `Правильная форма: <strong>${highlightStress(word.wordWithStress)}</strong>
             → <strong>${highlightStress(correctForm)}</strong>`;
    } else {
        correctDiv.innerHTML = '';
    }

    if (word.examples && word.examples.length > 0) {
        exampleDiv.textContent = `Пример: «${word.examples[0]}»`;
    } else {
        exampleDiv.textContent = '';
    }

    feedbackDiv.style.display = 'flex';
}

// ================================================================
// ГЕНЕРАЦИЯ ВАРИАНТОВ УДАРЕНИЯ
// ================================================================

function generateStressVariants(word, wordWithStress) {
    if (!word || !wordWithStress) return [];

    const lower = word.toLowerCase();
    const vowelPositions = getVowelPositions(lower);

    if (vowelPositions.length === 0) {
        return [{ text: wordWithStress, isCorrect: true }];
    }

    // Позиция ударной гласной в эталоне
    const correctStressIdx = getStressIndex(wordWithStress);

    const variants = vowelPositions.map(pos => {
        // Строим вариант: все строчные, на позиции pos — заглавная
        const text = lower.split('').map((ch, i) =>
            i === pos ? ch.toUpperCase() : ch
        ).join('');

        return {
            text,
            isCorrect: (pos === correctStressIdx)
        };
    });

    // Проверяем наличие правильного варианта
    const hasCorrect = variants.some(v => v.isCorrect);
    if (!hasCorrect) {
        variants.push({ text: wordWithStress, isCorrect: true });
    }

    // Убираем дубликаты
    const seen = new Set();
    const unique = variants.filter(v => {
        if (seen.has(v.text)) return false;
        seen.add(v.text);
        return true;
    });

    // Перемешиваем, берём до 4, гарантируем правильный
    const sliced = shuffle(unique).slice(0, 4);
    if (!sliced.some(v => v.isCorrect)) {
        sliced[sliced.length - 1] = { text: wordWithStress, isCorrect: true };
    }

    return sliced;
}

function getOneWrongVariant(word, correctStress) {
    const variants = generateStressVariants(word, correctStress);
    const wrong = variants.find(v => !v.isCorrect);
    return wrong ? wrong.text : word.toLowerCase();
}

/**
 * Возвращает номер слога (1-based), на который падает ударение.
 * Например: "договОр" → 3, "тОрты" → 1
 */
function getStressSyllable(wordWithStress) {
    const vowelPositions = getVowelPositions(wordWithStress);
    const stressIdx = getStressIndex(wordWithStress);
    if (stressIdx === -1 || vowelPositions.length === 0) return -1;

    // Ищем среди позиций гласных ту, что совпадает со stressIdx
    // Но нужно учесть: в wordWithStress гласные те же, что в word (строчные)
    // плюс одна заглавная. Приведём к нижнему регистру для подсчёта.
    const lower = wordWithStress.toLowerCase();
    const lowerVowels = getVowelPositions(lower);

    for (let i = 0; i < lowerVowels.length; i++) {
        if (lowerVowels[i] === stressIdx) return i + 1; // 1-based
    }
    return -1;
}

/**
 * Режим "Рифма": показываем рифму с пропуском вместо слова,
 * предлагаем 4 варианта (правильный + 3 случайных из allWords).
 *
 * Слово убирается из рифмы поиском по word (без учёта регистра).
 * Варианты — wordWithStress соседних слов.
 */
function renderRhymeTask(container) {
    const rhyme = currentWord.rhyme;
    const correct = currentWord.wordWithStress; // например: "шофЁра"

    // Форма без ударения: "шофЁра" → "шофёра"
    const formWithoutStress = correct.toLowerCase();

    let rhymeDisplay = rhyme.toLowerCase();
    let foundForm = formWithoutStress; // форма, которую нашли в рифме

    // Сначала пробуем найти точное совпадение формы
    if (rhymeDisplay.includes(formWithoutStress)) {
        rhymeDisplay = rhymeDisplay.replace(
            formWithoutStress,
            '<span class="rhyme-gap">_______</span>'
        );
    } else {
        // Если точного совпадения нет — ищем слово в рифме,
        // которое начинается с первых 4+ букв формы (основа слова)
        const stem = formWithoutStress.slice(0, Math.max(4, formWithoutStress.length - 3));

        // Разбиваем рифму на слова и ищем слово с нужной основой
        const rhymeWords = rhymeDisplay.match(/[а-яёa-z]+/gi) || [];
        const matchedWord = rhymeWords.find(w => w.startsWith(stem));

        if (matchedWord) {
            foundForm = matchedWord; // сохраняем найденную форму
            rhymeDisplay = rhymeDisplay.replace(
                matchedWord,
                '<span class="rhyme-gap">_______</span>'
            );
        } else {
            // Fallback: убираем последнее слово
            const words = rhymeDisplay.trim().split(/\s+/);
            foundForm = words[words.length - 1].replace(/[^а-яё]/gi, '');
            words[words.length - 1] = '<span class="rhyme-gap">_______</span>';
            rhymeDisplay = words.join(' ');
        }
    }

    // Варианты: разные ударения найденной формы
    // foundForm — это слово в той форме, что в рифме (строчное, без ударения)
    // correct — это эталон с ударением из БД
    // Если foundForm совпадает с formWithoutStress — всё хорошо
    // Если foundForm другая форма — строим правильный вариант из неё,
    // сохраняя позицию ударного слога как в correct
    let correctVariant = correct;

    if (foundForm !== formWithoutStress) {
        // Пересчитываем ударение: берём номер ударного слога из correct
        // и ставим его в foundForm
        const stressSyl = getStressSyllable(correct);
        correctVariant = applyStressToForm(foundForm, stressSyl);
    }

    const variants = generateStressVariants(foundForm, correctVariant);

    container.innerHTML = `
        <div class="rhyme-task-display">
            <div class="rhyme-task-text">${rhymeDisplay}</div>
        </div>
        <p class="text-center text-muted small mb-2">
            Вставьте слово с правильным ударением:
        </p>
        <div class="answer-options">
            ${shuffle(variants).map(v => `
                <button class="answer-btn"
                        data-correct="${v.isCorrect}"
                        data-variant="${v.text}">
                    ${highlightStress(v.text)}
                </button>
            `).join('')}
        </div>
    `;

    container.querySelectorAll('.answer-btn').forEach(btn => {
        btn.addEventListener('click', handleAnswer);
    });
}

/**
 * Ставит ударение на stressSyl-й слог (1-based) в слове form.
 * Например: applyStressToForm("шофёров", 2) → "шофЁров"
 */
function applyStressToForm(form, stressSyl) {
    if (stressSyl === -1) return form;

    const vowelPositions = getVowelPositions(form);
    if (stressSyl > vowelPositions.length) {
        // Если слогов меньше — берём последний
        stressSyl = vowelPositions.length;
    }

    const stressCharIdx = vowelPositions[stressSyl - 1];
    return form.split('').map((ch, i) =>
        i === stressCharIdx ? ch.toUpperCase() : ch
    ).join('');
}

/**
 * Режим "Аналогия": по центру — текущее слово с ударением.
 * Определяем номер ударного слога.
 * Из allWords подбираем слова с таким же номером слога — это правильные.
 * Остальные — дистракторы с другим номером слога.
 * Задача: выбрать одно слово с таким же ударным слогом.
 */
function renderAnalogyTask(container) {
    const correct = currentWord.wordWithStress;
    const targetSyl = getStressSyllable(correct);

    // Слова с тем же номером ударного слога (кроме текущего)
    const sameSyllable = allWords.filter(w =>
        w.id !== currentWord.id &&
        getStressSyllable(w.wordWithStress) === targetSyl &&
        getVowelPositions(w.word).length > 1 // не однослоговые
    );

    // Слова с другим номером ударного слога
    const diffSyllable = allWords.filter(w =>
        w.id !== currentWord.id &&
        getStressSyllable(w.wordWithStress) !== targetSyl &&
        getVowelPositions(w.word).length > 1
    );

    if (sameSyllable.length === 0 || diffSyllable.length === 0) {
        // Недостаточно слов для аналогии — переключаемся на обычный выбор
        renderStressSelect(container);
        el('taskTypeText').textContent = 'Выберите правильное ударение';
        return;
    }

    // 1 правильный вариант + 3 дистрактора
    const correctOption = shuffle(sameSyllable)[0];
    const distractorOptions = shuffle(diffSyllable).slice(0, 3);

    const options = shuffle([
        { text: correctOption.wordWithStress, isCorrect: true },
        ...distractorOptions.map(w => ({
            text: w.wordWithStress,
            isCorrect: false
        }))
    ]);

    container.innerHTML = `
        <div class="analogy-task-display">
            <div class="analogy-task-label">Образец — ударение на ${targetSyl}-м слоге:</div>
            <div class="analogy-task-word">${currentWord.word}</div>
            <div class="analogy-task-hint">
                Найдите слово с ударением на <strong>${targetSyl}-м слоге</strong>
            </div>
        </div>
        <div class="answer-options">
            ${options.map(v => `
                <button class="answer-btn"
                        data-correct="${v.isCorrect}"
                        data-variant="${v.text}">
                    ${highlightStress(v.text)}
                </button>
            `).join('')}
        </div>
    `;

    container.querySelectorAll('.answer-btn').forEach(btn => {
        btn.addEventListener('click', handleAnswer);
    });
}

/**
 * Возвращает читаемое описание позиции ударения.
 * targetSyl — номер ударного слога (1-based)
 * totalSyl  — всего слогов в слове
 */
function getSyllableLabel(targetSyl, totalSyl) {
    // Считаем с конца для удобства
    const fromEnd = totalSyl - targetSyl; // 0 = последний, 1 = предпоследний...
    if (fromEnd === 0) return 'последнем слоге';
    if (fromEnd === 1) return 'предпоследнем слоге';
    if (fromEnd === 2) return 'третьем слоге с конца';
    return `${targetSyl}-м слоге`;
}

// ================================================================
// ОБРАБОТКА ОТВЕТА
// ================================================================

function handleAnswer(e) {
    if (answerLocked) return;
    answerLocked = true;

    const btn = e.currentTarget;
    const isCorrect = (btn.dataset.correct === 'true');
    const userAnswer = btn.dataset.variant;

    // Блокируем все кнопки
    document.querySelectorAll('.answer-btn, .context-option').forEach(b => {
        b.disabled = true;
        b.style.pointerEvents = 'none';
    });

    if (isCorrect) {
        btn.classList.add('correct');
        correctAnswers++;
        el('correctCount').textContent = correctAnswers;
        el('userScore').textContent = correctAnswers * 10;
        showFeedback(true, currentWord.wordWithStress, currentWord);

    } else {
        btn.classList.add('incorrect');

        // Подсвечиваем правильный вариант
        document.querySelectorAll('.answer-btn, .context-option').forEach(b => {
            if (b.dataset.correct === 'true') b.classList.add('correct');
        });

        // Сохраняем ошибку
        const mistake = {
            wordId: currentWord.id,
            word: currentWord.word,
            userAnswer,
            correctAnswer: currentWord.wordWithStress,
            definition: currentWord.definition || '',
            partOfSpeech: currentPOS,
            examples: currentWord.examples || [],
            rhyme: currentWord.rhyme || null,
            timestamp: new Date().toISOString()
        };
        sessionMistakes.push(mistake);
        el('mistakeCount').textContent = sessionMistakes.length;

        addToErrorCloud(mistake);
        showFeedback(false, currentWord.wordWithStress, currentWord);
    }

    // Показываем кнопку "Следующее слово"
    el('nextWordBtn').style.display = 'block';
}

// ================================================================
// ОБРАТНАЯ СВЯЗЬ
// ================================================================

function showFeedback(isCorrect, correctAnswer, word) {
    const feedbackDiv = el('feedbackMessage');
    const iconDiv = el('feedbackIcon');
    const textDiv = el('feedbackText');
    const correctDiv = el('feedbackCorrect');
    const exampleDiv = el('feedbackExample');

    feedbackDiv.className =
        `feedback-message ${isCorrect ? 'correct-feedback' : 'incorrect-feedback'}`;

    iconDiv.textContent = isCorrect ? '✅' : '❌';
    textDiv.textContent = isCorrect ? 'Правильно!' : 'Неверно!';

    if (!isCorrect) {
        correctDiv.innerHTML =
            `Правильно: <strong>${highlightStress(correctAnswer)}</strong>`;
    } else {
        correctDiv.innerHTML = '';
    }

    // Пример из базы
    if (word.examples && word.examples.length > 0) {
        exampleDiv.textContent = `Пример: «${word.examples[0]}»`;
    } else {
        exampleDiv.textContent = '';
    }

    feedbackDiv.style.display = 'flex';
}

// ================================================================
// ОБЛАКО ОШИБОК
// ================================================================

function addToErrorCloud(mistake) {
    const id = mistake.wordId;
    if (globalErrorCloud[id]) {
        globalErrorCloud[id].count =
            (globalErrorCloud[id].count || 1) + 1;
        globalErrorCloud[id].lastMistake = mistake.timestamp;
    } else {
        globalErrorCloud[id] = {
            wordId: id,
            word: mistake.word,
            correctAnswer: mistake.correctAnswer,
            definition: mistake.definition,
            examples: mistake.examples,
            rhyme: mistake.rhyme,
            count: 1,
            firstMistake: mistake.timestamp,
            lastMistake: mistake.timestamp
        };
    }
    renderErrorCloud();
    updateErrorsBadge();
    updateMistakesReviewCard();
}

function renderErrorCloud() {
    const cloud = el('errorWordCloud');
    const entries = Object.values(globalErrorCloud);

    if (entries.length === 0) {
        cloud.innerHTML =
            '<p class="text-muted small mb-0">Ошибок пока нет 🎉</p>';
        el('practiceErrorsBtn').style.display = 'none';
        return;
    }

    const sorted = [...entries].sort((a, b) => b.count - a.count);
    cloud.innerHTML = sorted.map(e => `
        <span class="error-word-tag"
              title="${e.definition || ''}"
              onclick="focusOnErrorWord('${e.wordId}')">
            ${highlightStress(e.correctAnswer)}
            <span class="error-count">${e.count}</span>
        </span>
    `).join('');

    el('practiceErrorsBtn').style.display = 'block';
}

function updateErrorsBadge() {
    el('errorCount').textContent = Object.keys(globalErrorCloud).length;
}

window.practiceErrors = function () {
    currentMode = 'mistakes-review';
    const card = el('modeCardErrors');
    if (card) {
        document.querySelectorAll('.mode-card').forEach(c => c.classList.remove('active'));
        card.classList.add('active');
    }
    beginTraining();
};

window.practiceErrorsFromModal = function () {
    if (resultsModalInstance) resultsModalInstance.hide();
    setTimeout(() => {
        currentMode = 'mistakes-review';
        beginTraining();
    }, 400);
};

window.focusOnErrorWord = function (wordId) {
    const e = globalErrorCloud[wordId];
    if (!e) return;
    const rhymeInfo = e.rhyme ? `\nРифма: ${e.rhyme}` : '';
    alert(
        `Слово: ${e.word}\n` +
        `Правильно: ${e.correctAnswer}\n` +
        `Ошибок: ${e.count}\n` +
        `${e.definition || ''}${rhymeInfo}`
    );
};

// ================================================================
// СЛОВНИК С ОТМЕТКАМИ
// ================================================================

function renderWordbook(filter = 'all') {
    const list = el('wordbookList');
    if (!list || allWords.length === 0) return;

    let words = [...allWords];
    if (filter === 'marked') {
        words = words.filter(w =>
            markedWords[w.id] === 'marked' || markedWords[w.id] === 'hard'
        );
    } else if (filter === 'hard') {
        words = words.filter(w => markedWords[w.id] === 'hard');
    }

    if (words.length === 0) {
        list.innerHTML =
            '<p class="text-muted small text-center py-2">Ничего не найдено</p>';
        return;
    }

    list.innerHTML = words.map(w => {
        const mark = markedWords[w.id];
        const hasError = !!globalErrorCloud[w.id];
        const errCount = globalErrorCloud[w.id]?.count || 0;
        let itemClass = 'wordbook-item';
        if (mark === 'hard') itemClass += ' marked-hard';
        else if (mark === 'marked') itemClass += ' marked';

        // Показываем иконку рифмы если есть
        const rhymeIcon = w.rhyme
            ? `<i class="bi bi-music-note text-warning ms-1"
                  title="${w.rhyme.toLowerCase()}"></i>`
            : '';

        return `
            <div class="${itemClass}">
                <div style="min-width:0; flex:1;">
                    <div class="word-stress-display">
                        ${highlightStress(w.wordWithStress)}${rhymeIcon}
                        ${hasError
                ? `<span class="badge bg-danger ms-1"
                                     title="${errCount} ошибок">×${errCount}</span>`
                : ''}
                    </div>
                    <small class="text-muted d-block text-truncate"
                           style="max-width:160px;" title="${w.definition}">
                        ${w.definition}
                    </small>
                </div>
                <div class="d-flex gap-1 ms-2 flex-shrink-0">
                    <button class="mark-btn ${mark === 'marked' ? 'active' : ''}"
                            onclick="toggleMark('${w.id}','marked')"
                            title="Отметить">⭐</button>
                    <button class="mark-btn ${mark === 'hard' ? 'hard-active' : ''}"
                            onclick="toggleMark('${w.id}','hard')"
                            title="Сложное">🔴</button>
                </div>
            </div>
        `;
    }).join('');

    // Кнопка "Тренировать отмеченные"
    const markedCount = Object.keys(markedWords).filter(id =>
        allWords.some(w => w.id === id)
    ).length;
    const trainBtn = el('trainMarkedBtn');
    if (trainBtn) {
        trainBtn.style.display = markedCount > 0 ? 'block' : 'none';
        trainBtn.innerHTML =
            `<i class="bi bi-play-fill"></i> Тренировать отмеченные (${markedCount})`;
    }
}

window.toggleMark = function (wordId, markType) {
    if (markedWords[wordId] === markType) {
        delete markedWords[wordId];
    } else {
        markedWords[wordId] = markType;
    }
    renderWordbook(getActiveFilter());
    saveUserData();
};

function getActiveFilter() {
    if (el('filterMarked')?.classList.contains('active')) return 'marked';
    if (el('filterHard')?.classList.contains('active')) return 'hard';
    return 'all';
}

window.filterWordbook = function (filter) {
    ['filterAll', 'filterMarked', 'filterHard'].forEach(id => {
        el(id)?.classList.remove('active');
    });
    const map = { all: 'filterAll', marked: 'filterMarked', hard: 'filterHard' };
    el(map[filter])?.classList.add('active');
    renderWordbook(filter);
};

window.trainMarkedWords = function () {
    const markedIds = Object.keys(markedWords).filter(id =>
        allWords.some(w => w.id === id)
    );
    if (markedIds.length === 0) {
        alert('Нет отмеченных слов. Отметьте слова ⭐ или 🔴 в словнике.');
        return;
    }

    currentMode = 'stress-select';
    wordsForTraining = shuffle(allWords.filter(w => markedIds.includes(w.id)))
        .slice(0, 15);
    currentWordIndex = 0;
    correctAnswers = 0;
    sessionMistakes = [];
    answerLocked = false;

    el('correctCount').textContent = '0';
    el('mistakeCount').textContent = '0';
    el('userScore').textContent = '0';
    el('totalWords').textContent = wordsForTraining.length;
    el('modeBadge').textContent = 'Отмеченные слова';
    el('trainingProgressBar').style.width = '0%';

    el('modeSelection').style.display = 'none';
    el('trainingZone').style.display = 'block';

    startTime = Date.now();
    startTimer();
    lockSidebar();
    showNextWord();
};

// ================================================================
// ЗАВЕРШЕНИЕ ТРЕНИРОВКИ
// ================================================================

async function finishTraining() {
    clearInterval(timerInterval);

    const totalSec = Math.floor((Date.now() - startTime) / 1000);
    const accuracy = wordsForTraining.length > 0
        ? Math.round((correctAnswers / wordsForTraining.length) * 100)
        : 0;

    // Снижаем счётчик ошибок для слов, пройденных верно
    wordsForTraining.forEach(w => {
        const wasMistake = sessionMistakes.some(m => m.wordId === w.id);
        if (!wasMistake && globalErrorCloud[w.id]) {
            globalErrorCloud[w.id].count--;
            if (globalErrorCloud[w.id].count <= 0) {
                delete globalErrorCloud[w.id];
            }
        }
    });

    renderErrorCloud();
    updateErrorsBadge();
    updateMistakesReviewCard();

    await saveResults(totalSec, accuracy);
    unlockSidebar();
    showResults(totalSec, accuracy);
}

async function saveResults(totalTime, accuracy) {
    try {
        const userRef = doc(db, 'users', currentUser.uid);
        const updates = {
            'progress.wordsCompleted': increment(correctAnswers),
            'progress.lastActivity': new Date().toISOString(),
            [`partsOfSpeech.${currentPOS}.completed`]: increment(correctAnswers),
            errorCloud: globalErrorCloud,
            markedWords: markedWords
        };

        if (sessionMistakes.length > 0) {
            updates.mistakes = arrayUnion(...sessionMistakes.map(m => ({
                ...m,
                session: `${currentPOS}_${Date.now()}`
            })));
        }

        await updateDoc(userRef, updates);
    } catch (err) {
        console.error('Ошибка сохранения результатов:', err);
    }
}

async function saveUserData() {
    if (!currentUser) return;
    try {
        await updateDoc(doc(db, 'users', currentUser.uid), {
            errorCloud: globalErrorCloud,
            markedWords: markedWords
        });
    } catch (err) {
        console.error('Ошибка сохранения данных:', err);
    }
}

// ================================================================
// ПОКАЗ РЕЗУЛЬТАТОВ
// ================================================================

function showResults(totalSec, accuracy) {
    el('finalCorrect').textContent = correctAnswers;
    el('finalMistakes').textContent = sessionMistakes.length;
    el('finalAccuracy').textContent = accuracy + '%';
    el('finalTime').textContent = formatTime(totalSec);

    const icon = el('resultIcon');
    const title = el('resultTitle');
    const sub = el('resultSubtitle');

    if (accuracy >= 90) {
        icon.textContent = '🏆';
        title.textContent = 'Отлично!';
        sub.textContent = 'Превосходный результат!';
    } else if (accuracy >= 70) {
        icon.textContent = '👍';
        title.textContent = 'Хорошо!';
        sub.textContent = 'Повторите слова, вызвавшие затруднение.';
    } else {
        icon.textContent = '📚';
        title.textContent = 'Нужно повторить';
        sub.textContent = 'Проработайте ошибки и попробуйте снова.';
    }

    // Разбор ошибок
    const container = el('mistakesListContainer');
    if (sessionMistakes.length > 0) {
        container.style.display = 'block';
        el('mistakesList').innerHTML = sessionMistakes.map(m => {
            // Рифма в разборе ошибок (если есть)
            const rhymeBlock = m.rhyme
                ? `<div class="mt-1 p-2 rounded"
                         style="background:#fffbf0; border-left:3px solid #ffc107;
                                font-style:italic; font-size:0.85rem; color:#6d4c00;">
                       <i class="bi bi-music-note text-warning"></i>
                       ${formatRhyme(m.rhyme)}
                   </div>`
                : '';

            return `
                <div class="mistake-item-result">
                    <div class="d-flex justify-content-between align-items-start">
                        <div style="flex:1;">
                            <strong>${m.word}</strong>
                            <div class="mt-1">
                                <span class="text-danger text-decoration-line-through">
                                    ${m.userAnswer}
                                </span>
                                <i class="bi bi-arrow-right mx-2 text-muted"></i>
                                <span class="text-success fw-bold">
                                    ${highlightStress(m.correctAnswer)}
                                </span>
                            </div>
                            <small class="text-muted">${m.definition}</small>
                            ${rhymeBlock}
                        </div>
                    </div>
                </div>
            `;
        }).join('');

        el('practiceErrorsBtnModal').style.display = 'block';
    } else {
        container.style.display = 'none';
        el('practiceErrorsBtnModal').style.display = 'none';
    }

    // Следующий шаг
    const nextBlock = el('nextStepBlock');
    if (sessionMistakes.length > 0) {
        nextBlock.innerHTML =
            `<i class="bi bi-cloud-fill text-danger"></i>
             <strong>${sessionMistakes.length} слов</strong>
             добавлено в облако ошибок для повторной проработки.`;
    } else {
        nextBlock.innerHTML =
            `<i class="bi bi-star-fill text-warning"></i>
             Отличный результат! Попробуйте итоговый тест.`;
    }

    resultsModalInstance = new bootstrap.Modal(el('resultsModal'));
    resultsModalInstance.show();
}

// ================================================================
// ВЫХОД В МЕНЮ
// ================================================================

window.exitToMenu = function () {
    clearInterval(timerInterval);
    answerLocked = false;
    unlockSidebar();

    el('trainingZone').style.display = 'none';
    el('modeSelection').style.display = 'block';

    el('trainingProgressBar').style.width = '0%';
    el('currentWord').textContent = '—';
    el('feedbackMessage').style.display = 'none';
    el('nextWordBtn').style.display = 'none';
    el('rhymeHint').style.display = 'none';
};

window.abortTraining = function () {
    // Подтверждение
    if (!confirm('Прервать тренировку? Результаты за отвеченные слова будут засчитаны.')) {
        return;
    }

    clearInterval(timerInterval);
    unlockSidebar();

    const totalSec = Math.floor((Date.now() - startTime) / 1000);

    // Считаем точность только по отвеченным словам
    const answeredCount = correctAnswers + sessionMistakes.length;
    const accuracy = answeredCount > 0
        ? Math.round((correctAnswers / answeredCount) * 100)
        : 0;

    // Обрезаем массив до отвеченных слов
    wordsForTraining = wordsForTraining.slice(0, answeredCount);

    // Сохраняем и показываем результаты
    saveResults(totalSec, accuracy).then(() => {
        showResults(totalSec, accuracy);
    });
};

// Блокирует боковую панель во время тренировки
function lockSidebar() {
    // Блокируем словник
    const wordbook = document.querySelector('.wordbook-section');
    if (wordbook) {
        wordbook.classList.add('sidebar-blocked');
        // Добавляем подпись поверх размытия
        if (!wordbook.querySelector('.sidebar-blocked-label')) {
            const label = document.createElement('div');
            label.className = 'sidebar-blocked-label';
            label.innerHTML = '<i class="bi bi-lock-fill"></i> Доступно после тренировки';
            wordbook.appendChild(label);
        }
    }

    // Блокируем кнопку "Проработать" в облаке ошибок
    const errorCloud = document.querySelector('.error-cloud');
    if (errorCloud) {
        errorCloud.classList.add('error-cloud-blocked');
    }
}

// Разблокирует боковую панель
function unlockSidebar() {
    const wordbook = document.querySelector('.wordbook-section');
    if (wordbook) {
        wordbook.classList.remove('sidebar-blocked');
        const label = wordbook.querySelector('.sidebar-blocked-label');
        if (label) label.remove();
    }

    const errorCloud = document.querySelector('.error-cloud');
    if (errorCloud) {
        errorCloud.classList.remove('error-cloud-blocked');
    }
}