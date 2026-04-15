import { auth, db } from '../js/firebase-config.js';
import { onAuthStateChanged, signOut } from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js';
import { doc, getDoc } from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js';

// Проверка авторизации и загрузка данных пользователя
onAuthStateChanged(auth, async (user) => {
    if (user) {
        // Загружаем данные пользователя из Firestore
        const userDoc = await getDoc(doc(db, 'users', user.uid));
        
        if (userDoc.exists()) {
            const userData = userDoc.data();
            
            // Отображаем имя пользователя
            document.getElementById('userName').textContent = userData.name;
            
            // Проверяем, что пользователь на правильной странице
            const currentPage = window.location.pathname;
            const userRole = userData.role;
            
            const rolePages = {
                'student': 'student.html',
                'teacher': 'teacher.html',
                'admin': 'admin.html'
            };
            
            if (!currentPage.includes(rolePages[userRole])) {
                // Перенаправляем на правильную страницу
                window.location.href = rolePages[userRole];
            }
            
            // Обновляем статистику (если есть элемент)
            const wordsElement = document.getElementById('wordsCompleted');
            if (wordsElement && userData.progress) {
                wordsElement.textContent = userData.progress.wordsCompleted;
            }
        }
    } else {
        // Если не авторизован, перенаправляем на страницу входа
        window.location.href = '../index.html';
    }
});

// Обработка выхода
document.getElementById('logoutBtn').addEventListener('click', async () => {
    try {
        await signOut(auth);
        window.location.href = '../index.html';
    } catch (error) {
        console.error('Ошибка выхода:', error);
        alert('Ошибка при выходе из системы');
    }
});
