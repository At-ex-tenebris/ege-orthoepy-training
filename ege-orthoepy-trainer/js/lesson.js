import { auth, db } from '../js/firebase-config.js';
import { onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js';
import { doc, getDoc, updateDoc, arrayUnion } from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js';

let currentUser = null;
let currentSection = 1;
let totalSections = 1;
let currentQuizQuestion = 1;
let quizAnswers = {}; // Теперь ответы собираются динамически
let userAnswers = {};
let lessonId = 'unknown'; // ID текущего урока

// Инициализация после загрузки DOM
document.addEventListener('DOMContentLoaded', function() {
    // Получаем ID урока из тега body
    lessonId = document.body.getAttribute('data-lesson') || 'unknown';
    
    // Подсчитываем количество секций
    const sections = document.querySelectorAll('.lesson-section');
    totalSections = sections.length;
    if (document.getElementById('totalSections')) {
        document.getElementById('totalSections').textContent = totalSections;
    }

    // Собираем правильные ответы из атрибутов data-answer
    document.querySelectorAll('.quiz-question').forEach(q => {
        const qNum = q.getAttribute('data-question');
        const correctAns = q.getAttribute('data-answer');
        if (qNum && correctAns) {
            quizAnswers[`q${qNum}`] = correctAns;
        }
    });

    const quizNextBtn = document.getElementById('quizNextBtn');
    const quizPrevBtn = document.getElementById('quizPrevBtn');
    const completeBtn = document.getElementById('completeLesson');
    const nextLessonBtn = document.getElementById('nextLessonBtn');

    if (quizNextBtn) quizNextBtn.addEventListener('click', handleQuizNext);
    if (quizPrevBtn) quizPrevBtn.addEventListener('click', handleQuizPrev);

    function handleQuizNext() {
        const currentQuestion = document.querySelector(`.quiz-question[data-question="${currentQuizQuestion}"]`);
        const selectedOption = currentQuestion.querySelector('input[type="radio"]:checked');
        
        if (!selectedOption) {
            alert('⚠️ Пожалуйста, выберите ответ перед продолжением');
            return;
        }
        
        userAnswers[`q${currentQuizQuestion}`] = selectedOption.value;
        const totalQuestions = Object.keys(quizAnswers).length;
        
        if (currentQuizQuestion < totalQuestions) {
            currentQuestion.style.display = 'none';
            currentQuizQuestion++;
            document.querySelector(`.quiz-question[data-question="${currentQuizQuestion}"]`).style.display = 'block';
            quizPrevBtn.style.display = 'inline-block';
            
            if (currentQuizQuestion === totalQuestions) {
                quizNextBtn.innerHTML = 'Завершить тест <i class="bi bi-check-circle"></i>';
            }
        } else {
            showQuizResults();
        }
    }

    function handleQuizPrev() {
        const currentQuestion = document.querySelector(`.quiz-question[data-question="${currentQuizQuestion}"]`);
        currentQuestion.style.display = 'none';
        currentQuizQuestion--;
        document.querySelector(`.quiz-question[data-question="${currentQuizQuestion}"]`).style.display = 'block';
        
        if (currentQuizQuestion === 1) quizPrevBtn.style.display = 'none';
        quizNextBtn.innerHTML = 'Далее <i class="bi bi-arrow-right"></i>';
    }

    function showQuizResults() {
        let correctCount = 0;
        const totalQuestions = Object.keys(quizAnswers).length;
        
        for (let q in quizAnswers) {
            if (userAnswers[q] === quizAnswers[q]) correctCount++;
        }
        
        document.querySelectorAll('.quiz-question').forEach(q => q.style.display = 'none');
        document.querySelector('.quiz-navigation').style.display = 'none';
        
        const resultDiv = document.getElementById('quizResult');
        const resultIcon = document.getElementById('resultIcon');
        const resultTitle = document.getElementById('resultTitle');
        const resultText = document.getElementById('resultText');
        
        if (correctCount === totalQuestions) {
            resultIcon.innerHTML = '🎉';
            resultTitle.textContent = 'Отлично!';
            resultTitle.style.color = '#28a745';
            resultText.textContent = 'Вы правильно ответили на все вопросы! Материал усвоен на 100%.';
        } else if (correctCount >= totalQuestions - 1) {
            resultIcon.innerHTML = '👍';
            resultTitle.textContent = 'Хорошо!';
            resultTitle.style.color = '#0d6efd';
            resultText.textContent = `Правильных ответов: ${correctCount} из ${totalQuestions}. Неплохой результат!`;
        } else {
            resultIcon.innerHTML = '📖';
            resultTitle.textContent = 'Нужно повторить';
            resultTitle.style.color = '#ffc107';
            resultText.textContent = `Правильных ответов: ${correctCount} из ${totalQuestions}. Вернитесь к изучению теории.`;
        }
        
        resultDiv.style.display = 'block';
        if (completeBtn) completeBtn.style.display = 'inline-block';
    }

    // Завершение урока
    if (completeBtn) {
        completeBtn.addEventListener('click', async () => {
            if (!currentUser) {
                alert('Ошибка: пользователь не авторизован');
                return;
            }
            try {
                // Сохраняем динамический ID урока
                await updateDoc(doc(db, 'users', currentUser.uid), {
                    lessonsCompleted: arrayUnion(lessonId)
                });
                
                alert('✅ Урок успешно завершен!');
                completeBtn.style.display = 'none';
                if (nextLessonBtn) nextLessonBtn.style.display = 'inline-block';
            } catch (error) {
                console.error('Ошибка при завершении урока:', error);
                alert('❌ Ошибка при сохранении прогресса: ' + error.message);
            }
        });
    }
    
    updateLessonProgress();
});

// Проверка авторизации
onAuthStateChanged(auth, async (user) => {
    if (user) {
        currentUser = user;
        const userDoc = await getDoc(doc(db, 'users', user.uid));
        if (userDoc.exists()) {
            document.getElementById('userName').textContent = userDoc.data().name;
        } else {
            document.getElementById('userName').textContent = 'Пользователь';
        }
    } else {
        window.location.href = '../../index.html';
    }
});

// Обновление прогресса урока при скролле
window.addEventListener('scroll', updateLessonProgress);

function updateLessonProgress() {
    const sections = document.querySelectorAll('.lesson-section');
    const windowHeight = window.innerHeight;
    const scrollTop = window.scrollY;
    
    sections.forEach((section, index) => {
        const sectionTop = section.offsetTop;
        if (scrollTop + windowHeight / 2 >= sectionTop) {
            currentSection = index + 1;
        }
    });
    
    if (totalSections > 0) {
        const progress = (currentSection / totalSections) * 100;
        const progressBar = document.getElementById('lessonProgressBar');
        if (progressBar) progressBar.style.width = progress + '%';
        const currSecEl = document.getElementById('currentSection');
        if (currSecEl) currSecEl.textContent = currentSection;
    }
}