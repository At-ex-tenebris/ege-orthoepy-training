import { auth, db } from '../js/firebase-config.js';
import { onAuthStateChanged, signOut } from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js';
import { doc, getDoc, updateDoc, query, collection, where, getDocs } from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js';

let currentTeacherData = null;
let currentTeacherId = null;

// Загрузка данных учителя
onAuthStateChanged(auth, async (user) => {
    if (user) {
        currentTeacherId = user.uid;
        const userDoc = await getDoc(doc(db, 'users', user.uid));
        
        if (userDoc.exists()) {
            currentTeacherData = userDoc.data();
            
            // Проверка роли
            if (currentTeacherData.role !== 'teacher') {
                window.location.href = `${currentTeacherData.role}.html`;
                return;
            }
            
            // Отображение данных
            document.getElementById('userName').textContent = currentTeacherData.name;
            document.getElementById('currentClassName').textContent = currentTeacherData.className || 'Не задано';
            document.getElementById('classNameInput').value = currentTeacherData.className || '';
            
            // Загрузка списка учеников
            await loadStudents();
        }
    } else {
        window.location.href = '../index.html';
    }
});

// Сохранение названия класса
document.getElementById('saveClassNameBtn').addEventListener('click', async () => {
    const className = document.getElementById('classNameInput').value.trim();
    
    if (!className) {
        alert('Введите название класса');
        return;
    }
    
    try {
        await updateDoc(doc(db, 'users', currentTeacherId), {
            className: className
        });
        
        document.getElementById('currentClassName').textContent = className;
        alert('✅ Название класса сохранено!');
    } catch (error) {
        console.error('Ошибка сохранения:', error);
        alert('Ошибка при сохранении названия класса');
    }
});

// Добавление ученика по ID
document.getElementById('addStudentForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    
    const studentId = document.getElementById('studentIdInput').value.trim().toUpperCase();
    const messageDiv = document.getElementById('addStudentMessage');
    
    if (studentId.length !== 12) {
        showMessage('Ошибка: ID должен содержать 12 символов', 'danger');
        return;
    }
    
    try {
        // Ищем ученика по studentId
        const usersRef = collection(db, 'users');
        const q = query(usersRef, where('studentId', '==', studentId));
        const querySnapshot = await getDocs(q);
        
        if (querySnapshot.empty) {
            showMessage('❌ Ученик с таким ID не найден', 'danger');
            return;
        }
        
        const studentDoc = querySnapshot.docs[0];
        const studentData = studentDoc.data();
        const studentDocId = studentDoc.id;
        
        // Проверяем, не добавлен ли уже
        if (currentTeacherData.students && currentTeacherData.students.includes(studentId)) {
            showMessage('⚠️ Этот ученик уже добавлен в ваш класс', 'warning');
            return;
        }
        
        // Добавляем ученика в массив учителя
        const updatedStudents = currentTeacherData.students || [];
        updatedStudents.push(studentId);
        
        await updateDoc(doc(db, 'users', currentTeacherId), {
            students: updatedStudents
        });
        
        // Добавляем учителя в массив ученика
        const updatedTeachers = studentData.teachers || [];
        updatedTeachers.push(currentTeacherId);
        
        await updateDoc(doc(db, 'users', studentDocId), {
            teachers: updatedTeachers
        });
        
        showMessage(`✅ Ученик ${studentData.name} успешно добавлен в класс!`, 'success');
        document.getElementById('studentIdInput').value = '';
        
        // Обновляем список
        currentTeacherData.students = updatedStudents;
        await loadStudents();
        
    } catch (error) {
        console.error('Ошибка добавления ученика:', error);
        showMessage('❌ Ошибка при добавлении ученика', 'danger');
    }
});

// Загрузка списка учеников
async function loadStudents() {
    const studentsList = document.getElementById('studentsList');
    const studentCount = document.getElementById('studentCount');
    
    if (!currentTeacherData.students || currentTeacherData.students.length === 0) {
        studentsList.innerHTML = `
            <div class="text-center text-muted py-4">
                <i class="bi bi-inbox" style="font-size: 3rem;"></i>
                <p>У вас пока нет учеников в классе</p>
                <p><small>Добавьте учеников, используя их уникальный ID</small></p>
            </div>
        `;
        studentCount.textContent = '0';
        return;
    }
    
    studentCount.textContent = currentTeacherData.students.length;
    
    // Загружаем данные каждого ученика
    const studentsData = [];
    
    for (const studentId of currentTeacherData.students) {
        const usersRef = collection(db, 'users');
        const q = query(usersRef, where('studentId', '==', studentId));
        const querySnapshot = await getDocs(q);
        
        if (!querySnapshot.empty) {
            const studentDoc = querySnapshot.docs[0];
            studentsData.push({
                id: studentDoc.id,
                ...studentDoc.data()
            });
        }
    }
    
    // Отображаем список
    studentsList.innerHTML = studentsData.map((student, index) => `
        <div class="card mb-2">
            <div class="card-body">
                <div class="row align-items-center">
                    <div class="col-md-1 text-center">
                        <h4 class="mb-0">${index + 1}</h4>
                    </div>
                    <div class="col-md-3">
                        <strong><i class="bi bi-person"></i> ${student.name}</strong>
                    </div>
                    <div class="col-md-3">
                        <small class="text-muted">ID: ${student.studentId}</small>
                    </div>
                    <div class="col-md-3">
                        <small>Слов изучено: <strong>${student.progress?.wordsCompleted || 0}</strong></small>
                    </div>
                    <div class="col-md-2 text-end">
                        <button class="btn btn-sm btn-danger" onclick="removeStudent('${student.studentId}')">
                            <i class="bi bi-trash"></i>
                        </button>
                    </div>
                </div>
            </div>
        </div>
    `).join('');
}

// Удаление ученика (глобальная функция)
window.removeStudent = async function(studentId) {
    if (!confirm('Вы уверены, что хотите удалить этого ученика из класса?')) {
        return;
    }
    
    try {
        const updatedStudents = currentTeacherData.students.filter(id => id !== studentId);
        
        await updateDoc(doc(db, 'users', currentTeacherId), {
            students: updatedStudents
        });
        
        currentTeacherData.students = updatedStudents;
        await loadStudents();
        alert('✅ Ученик удален из класса');
    } catch (error) {
        console.error('Ошибка удаления:', error);
        alert('❌ Ошибка при удалении ученика');
    }
};

// Показ сообщений
function showMessage(message, type) {
    const messageDiv = document.getElementById('addStudentMessage');
    messageDiv.className = `alert alert-${type}`;
    messageDiv.textContent = message;
    messageDiv.style.display = 'block';
    
    setTimeout(() => {
        messageDiv.style.display = 'none';
    }, 5000);
}

// Выход
document.getElementById('logoutBtn').addEventListener('click', async () => {
    await signOut(auth);
    window.location.href = '../index.html';
});
