import { auth, db } from './firebase-config.js';
import { createUserWithEmailAndPassword, signInWithEmailAndPassword, onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js';
import { doc, setDoc, getDoc } from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js';

// Элементы DOM
const loginForm = document.getElementById('loginForm');
const registerForm = document.getElementById('registerForm');
const showRegisterLink = document.getElementById('showRegister');
const showLoginLink = document.getElementById('showLogin');
const errorMessage = document.getElementById('errorMessage');
const successMessage = document.getElementById('successMessage');

// Переключение между формами
showRegisterLink.addEventListener('click', (e) => {
    e.preventDefault();
    loginForm.style.display = 'none';
    registerForm.style.display = 'block';
    hideMessages();
    document.querySelector('.card-title').innerHTML = '<i class="bi bi-person-plus-fill"></i> Регистрация';
});

showLoginLink.addEventListener('click', (e) => {
    e.preventDefault();
    registerForm.style.display = 'none';
    loginForm.style.display = 'block';
    hideMessages();
    document.querySelector('.card-title').innerHTML = '<i class="bi bi-mortarboard-fill"></i> Вход в систему';
});

// Функции отображения сообщений
function showError(message) {
    errorMessage.textContent = message;
    errorMessage.style.display = 'block';
    successMessage.style.display = 'none';
}

function showSuccess(message) {
    successMessage.textContent = message;
    successMessage.style.display = 'block';
    errorMessage.style.display = 'none';
}

function hideMessages() {
    errorMessage.style.display = 'none';
    successMessage.style.display = 'none';
}

// Функция блокировки кнопки
function setLoadingState(button, isLoading) {
    if (isLoading) {
        button.disabled = true;
        button.innerHTML = '<span class="spinner"></span> Загрузка...';
    } else {
        button.disabled = false;
        if (button.id === 'loginBtn') {
            button.innerHTML = '<i class="bi bi-box-arrow-in-right"></i> Войти';
        } else {
            button.innerHTML = '<i class="bi bi-person-plus"></i> Зарегистрироваться';
        }
    }
}

// Создание профиля пользователя в Firestore
// Генерация уникального 12-символьного ID для ученика
function generateStudentId(length = 12) {
    const characters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    let result = '';
    for (let i = 0; i < length; i++) {
        result += characters.charAt(Math.floor(Math.random() * characters.length));
    }
    return result;
}

// Создание профиля пользователя в Firestore
async function createUserProfile(userId, email, name, role = 'student') {
    try {
        const profileData = {
            email: email,
            name: name,
            role: role,
            createdAt: new Date().toISOString(),
            progress: {
                wordsCompleted: 0,
                totalWords: 0,
                lastActivity: null
            }
        };
        
        // Если пользователь - ученик, добавляем уникальный studentId
        if (role === 'student') {
            profileData.studentId = generateStudentId(12);
            profileData.teachers = []; // Массив ID учителей
            
            // Прогресс по частям речи
            profileData.partsOfSpeech = {
                noun: { completed: 0, total: 150, unlocked: true },
                verb: { completed: 0, total: 120, unlocked: false },
                adjective: { completed: 0, total: 80, unlocked: false },
                participle: { completed: 0, total: 70, unlocked: false },
                adverb: { completed: 0, total: 50, unlocked: false }
            };
            
            // Массив для хранения ошибок
            profileData.mistakes = [];
            
            // Завершенные уроки
            profileData.lessonsCompleted = [];
        }
        
        // Если пользователь - учитель, создаем пустой массив учеников
        if (role === 'teacher') {
            profileData.students = []; // Массив studentId учеников
            profileData.className = ''; // Название класса
        }
        
        // Если администратор
        if (role === 'admin') {
            profileData.permissions = ['manage_users', 'manage_content'];
        }
        
        await setDoc(doc(db, 'users', userId), profileData);
        console.log('Профиль пользователя создан в Firestore');
        return profileData;
    } catch (error) {
        console.error('Ошибка создания профиля:', error);
        throw error;
    }
}


// Получение роли пользователя из Firestore
async function getUserRole(userId) {
    try {
        const userDoc = await getDoc(doc(db, 'users', userId));
        if (userDoc.exists()) {
            return userDoc.data().role;
        } else {
            console.error('Профиль пользователя не найден');
            return null;
        }
    } catch (error) {
        console.error('Ошибка получения роли:', error);
        return null;
    }
}

// Перенаправление на основе роли
function redirectByRole(role) {
    const routes = {
        'student': 'pages/student.html',
        'teacher': 'pages/teacher.html',
        'admin': 'pages/admin.html'
    };
    
    const targetPage = routes[role] || 'pages/student.html';
    console.log(`Перенаправление на: ${targetPage}`);
    window.location.href = targetPage;
}

// Обработка входа
document.getElementById('loginFormElement').addEventListener('submit', async (e) => {
    e.preventDefault();
    
    const form = e.target;
    if (!form.checkValidity()) {
        e.stopPropagation();
        form.classList.add('was-validated');
        return;
    }
    
    const email = document.getElementById('loginEmail').value;
    const password = document.getElementById('loginPassword').value;
    const loginBtn = document.getElementById('loginBtn');
    
    setLoadingState(loginBtn, true);
    hideMessages();
    
    try {
        const userCredential = await signInWithEmailAndPassword(auth, email, password);
        const userId = userCredential.user.uid;
        
        // Получаем роль пользователя
        const role = await getUserRole(userId);
        
        if (role) {
            showSuccess('✅ Вход выполнен! Перенаправление...');
            setTimeout(() => {
                redirectByRole(role);
            }, 1000);
        } else {
            showError('Профиль пользователя не найден. Обратитесь к администратору.');
        }
        
    } catch (error) {
        let errorMsg = 'Ошибка входа: ';
        switch (error.code) {
            case 'auth/user-not-found':
                errorMsg += 'Пользователь не найден';
                break;
            case 'auth/wrong-password':
                errorMsg += 'Неверный пароль';
                break;
            case 'auth/invalid-email':
                errorMsg += 'Некорректный email';
                break;
            case 'auth/invalid-credential':
                errorMsg += 'Неверные данные для входа';
                break;
            default:
                errorMsg += error.message;
        }
        showError(errorMsg);
    } finally {
        setLoadingState(loginBtn, false);
    }
});

document.getElementById('registerFormElement').addEventListener('submit', async (e) => {
    e.preventDefault();
    
    const form = e.target;
    if (!form.checkValidity()) {
        e.stopPropagation();
        form.classList.add('was-validated');
        return;
    }
    
    const email = document.getElementById('registerEmail').value;
    const password = document.getElementById('registerPassword').value;
    const name = document.getElementById('registerName').value;
    const role = document.getElementById('registerRole').value; // ПОЛУЧАЕМ ВЫБРАННУЮ РОЛЬ
    const registerBtn = document.getElementById('registerBtn');
    
    setLoadingState(registerBtn, true);
    hideMessages();
    
    try {
        // 1. Создаем пользователя в Firebase Auth
        const userCredential = await createUserWithEmailAndPassword(auth, email, password);
        const userId = userCredential.user.uid;
        
        // 2. Создаем профиль в Firestore с выбранной ролью (student или teacher)
        await createUserProfile(userId, email, name, role);
        
        showSuccess('✅ Регистрация успешна! Добро пожаловать!');
        
        setTimeout(() => {
            // Перенаправляем на страницу в зависимости от роли
            redirectByRole(role);
        }, 1500);
        
    } catch (error) {
        console.error(error);
        let errorMsg = 'Ошибка регистрации: ';
        switch (error.code) {
            case 'auth/email-already-in-use':
                errorMsg += 'Этот email уже используется';
                break;
            case 'auth/weak-password':
                errorMsg += 'Слишком слабый пароль';
                break;
            default:
                errorMsg += 'Проверьте данные или интернет-соединение';
        }
        showError(errorMsg);
    } finally {
        setLoadingState(registerBtn, false);
    }
});

// Проверка авторизации при загрузке страницы
onAuthStateChanged(auth, async (user) => {
    if (user && window.location.pathname.includes('index.html')) {
        // Если пользователь уже авторизован на странице входа, перенаправляем
        const role = await getUserRole(user.uid);
        if (role) {
            redirectByRole(role);
        }
    }
});
