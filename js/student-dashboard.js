import { auth, db } from '../js/firebase-config.js';
import { onAuthStateChanged, signOut } from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js';
import { doc, getDoc, documentId, query, collection, where, getDocs } from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js';

let currentStudentData = null;

// Проверка авторизации и загрузка данных
onAuthStateChanged(auth, async (user) => {
    if (user) {
        const userDoc = await getDoc(doc(db, 'users', user.uid));
        
        if (userDoc.exists()) {
            currentStudentData = userDoc.data();
            
            if (currentStudentData.role !== 'student') {
                window.location.href = `${currentStudentData.role}.html`;
                return;
            }
            
            // Отображение данных
            document.getElementById('userName').textContent = currentStudentData.name;
            document.getElementById('studentId').textContent = currentStudentData.studentId || 'Не назначен';
            
            // Статистика
            const wordsCompleted = currentStudentData.progress?.wordsCompleted || 0;
            const totalWords = 470; // Сумма всех слов (150+120+80+70+50)
            const progressPercent = Math.round((wordsCompleted / totalWords) * 100);
            
            document.getElementById('wordsCompleted').textContent = wordsCompleted;
            document.getElementById('progressPercent').textContent = progressPercent;
            
            // Копирование ID
            document.getElementById('copyIdBtn').addEventListener('click', () => {
                navigator.clipboard.writeText(currentStudentData.studentId);
                alert('✅ ID скопирован в буфер обмена!');
            });
            
            // Загрузка списка учителей
            await loadTeachers();
            
            
            // Загрузка прогресса по частям речи
            loadPartsOfSpeechProgress();

            await markCompletedLessons();
        }
    } else {
        window.location.href = '../index.html';
    }
});

// Загрузка прогресса по частям речи
function loadPartsOfSpeechProgress() {
    // В будущем здесь будет реальный прогресс из Firestore
    // Пока оставляем заглушку для демонстрации
    const progressData = currentStudentData.partsOfSpeech || {
        noun: { completed: 0, total: 150 },
        verb: { completed: 0, total: 120 },
        adjective: { completed: 0, total: 80 },
        participle: { completed: 0, total: 70 },
        adverb: { completed: 0, total: 50 }
    };
    
    // Обновляем прогресс-бары
    Object.keys(progressData).forEach(pos => {
        const data = progressData[pos];
        const percent = Math.round((data.completed / data.total) * 100);
        
        const progressBar = document.getElementById(`progress-${pos}`);
        const wordsSpan = document.getElementById(`words-${pos}`);
        
        if (progressBar && wordsSpan) {
            progressBar.style.width = `${percent}%`;
            progressBar.setAttribute('aria-valuenow', percent);
            wordsSpan.textContent = data.completed;
        }
    });
    
    // Разблокировка карточек (логика будет улучшена позже)
    // Пока только существительные разблокированы
}

// Загрузка учителей
async function loadTeachers() {
    const teachersList = document.getElementById('teachersList');
    
    if (!currentStudentData.teachers || currentStudentData.teachers.length === 0) {
        teachersList.innerHTML = '<p class="text-muted small mb-0">У вас пока нет учителей</p>';
        return;
    }
    
    try {
        const teachersData = [];
        
        if (currentStudentData.teachers.length <= 10) {
            const usersRef = collection(db, 'users');
            const q = query(usersRef, where(documentId(), 'in', currentStudentData.teachers));
            const querySnapshot = await getDocs(q);
            
            querySnapshot.forEach((doc) => {
                teachersData.push({
                    id: doc.id,
                    ...doc.data()
                });
            });
        } else {
            for (const teacherId of currentStudentData.teachers) {
                const teacherDoc = await getDoc(doc(db, 'users', teacherId));
                if (teacherDoc.exists()) {
                    teachersData.push({
                        id: teacherDoc.id,
                        ...teacherDoc.data()
                    });
                }
            }
        }
        
        if (teachersData.length === 0) {
            teachersList.innerHTML = '<p class="text-muted small mb-0">Учителя не найдены</p>';
            return;
        }
        
        teachersList.innerHTML = teachersData.map((teacher) => `
            <div class="card mb-2">
                <div class="card-body py-2 px-3">
                    <div class="d-flex align-items-center">
                        <i class="bi bi-person-badge-fill text-primary me-2"></i>
                        <div style="flex: 1;">
                            <small><strong>${teacher.name}</strong></small><br>
                            <small class="text-muted">${teacher.className || 'Класс не указан'}</small>
                        </div>
                    </div>
                </div>
            </div>
        `).join('');
        
    } catch (error) {
        console.error('Ошибка загрузки учителей:', error);
        teachersList.innerHTML = '<p class="text-danger small mb-0">Ошибка загрузки</p>';
    }
}

async function markCompletedLessons() {
    if (!currentStudentData || !currentStudentData.lessonsCompleted) return;
    
    const completed = currentStudentData.lessonsCompleted; // Например: ["basics", "nouns"]

    // 2. АВТОМАТИЧЕСКАЯ РАЗБЛОКИРОВКА СЛЕДУЮЩИХ
    // Просто добавь сюда новые пары: 'текущий': 'следующий'
    const unlockMap = {
        'basics': 'nouns',
        'nouns': 'verbs',
        'verbs': 'adjectives'
    };

    completed.forEach(lessonId => {
        const nextId = unlockMap[lessonId];
        if (nextId) {
            const nextCard = document.querySelector(`.learning-card[data-lesson-id="${nextId}"]`);
            if (nextCard && nextCard.classList.contains('locked')) {
                // Разблокируем визуально
                nextCard.classList.remove('locked');
                nextCard.classList.add('unlocked');
                
                // Убираем замок
                const lock = nextCard.querySelector('.lock-overlay');
                if (lock) lock.remove();
                
                // Активируем кнопку
                const btn = nextCard.querySelector('a');
                if (btn) {
                    btn.disabled = false;
                    btn.classList.remove('btn-secondary');
                    btn.classList.add('btn-outline-primary');
                    btn.innerHTML = '<i class="bi bi-eye"></i> Изучить';
                    // Добавляем событие перехода, если оно было
                    btn.onclick = () => window.location.href = `lessons/${nextId}.html`;
                }
            }
        }
    });
    
    // 1. ОТМЕТКА ЗАВЕРШЕННЫХ
    completed.forEach(lessonId => {
        const card = document.querySelector(`.learning-card[data-lesson-id="${lessonId}"]`);
        if (!card) return; 

        const btn = card.querySelector('a.btn, button.btn');
        if (btn) {
            btn.classList.remove('btn-outline-primary', 'btn-outline-success', 'btn-secondary');
            btn.classList.add('btn-success');
            btn.innerHTML = '<i class="bi bi-check-circle-fill"></i> Завершено';
            btn.disabled = false; // Разрешаем кликнуть повторно, если надо
        }
    });
}

// Обработка кнопок "Начать тренировку"
document.querySelectorAll('.start-training').forEach(button => {
    button.addEventListener('click', (e) => {
        const pos = e.currentTarget.getAttribute('data-pos');
        
        const posNames = {
            'noun': 'Существительные',
            'verb': 'Глаголы',
            'adjective': 'Прилагательные',
            'participle': 'Причастия',
            'adverb': 'Наречия',
            'mixed': 'Смешанная тренировка'
        };
        
        alert(`🎯 Тренировка "${posNames[pos]}" будет реализована на следующих этапах!\n\nЗдесь будут интерактивные упражнения на постановку ударений.`);
        // Здесь будет переход на страницу тренировки
    });
});


// Обработка кнопок "Начать тренировку"
document.querySelectorAll('.start-training').forEach(button => {
    button.addEventListener('click', (e) => {
        const pos = e.currentTarget.getAttribute('data-pos');
        alert(`🎯 Тренировка "${pos}" будет реализована на следующих этапах!`);
        // Здесь будет переход на страницу тренировки
    });
});

// Выход
document.getElementById('logoutBtn').addEventListener('click', async () => {
    await signOut(auth);
    window.location.href = '../index.html';
});
