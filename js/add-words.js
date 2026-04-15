// Создайте файл js/add-words.js для добавления слов
import { db } from './firebase-config.js';
import { collection, addDoc } from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js';

const testWords = [
    {
        word: "каталог",
        wordWithStress: "каталОг",
        partOfSpeech: "noun",
        stressPosition: 6,
        definition: "Систематизированный перечень предметов, книг или товаров",
        examples: ["Библиотечный каталог", "Каталог товаров"]
    },
    {
        word: "звонит",
        wordWithStress: "звонИт",
        partOfSpeech: "verb",
        stressPosition: 5,
        definition: "Издавать звон, звонить",
        examples: ["Он звонИт мне каждый день", "Телефон звонИт"]
    },
    {
        word: "договор",
        wordWithStress: "договОр",
        partOfSpeech: "noun",
        stressPosition: 7,
        definition: "Соглашение между двумя или более сторонами",
        examples: ["Подписать договОр", "Условия договОра"]
    },
    {
        word: "свекла",
        wordWithStress: "свЁкла",
        partOfSpeech: "noun",
        stressPosition: 2,
        definition: "Овощное растение с корнеплодом",
        examples: ["Красная свЁкла", "Салат из свЁклы"]
    },
    {
        word: "красивее",
        wordWithStress: "красИвее",
        partOfSpeech: "adjective",
        stressPosition: 5,
        definition: "Сравнительная степень от 'красивый'",
        examples: ["Эта картина красИвее", "Стало красИвее"]
    }
];

async function addTestWords() {
    const dictRef = collection(db, 'dictionary');
    
    for (const word of testWords) {
        try {
            await addDoc(dictRef, {
                ...word,
                addedAt: new Date().toISOString()
            });
            console.log(`Добавлено слово: ${word.word}`);
        } catch (error) {
            console.error(`Ошибка добавления ${word.word}:`, error);
        }
    }
    
    alert('Тестовые слова добавлены!');
}

// Вызовите эту функцию один раз для добавления тестовых данных
addTestWords();
