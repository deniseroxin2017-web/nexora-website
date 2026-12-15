
document.addEventListener("DOMContentLoaded", () => {
  const API = "https://nexora-control-api.deniseroxin2017.workers.dev";
  const TOKEN_KEY = "nexora_employee_token";

  const authScreen = document.querySelector("#authScreen");
  const appShell = document.querySelector("#appShell");
  const loginForm = document.querySelector("#loginForm");
  const emailInput = document.querySelector("#employeeEmail");
  const passwordInput = document.querySelector("#employeePassword");
  const loginButton = document.querySelector("#loginButton");
  const loginStatus = document.querySelector("#loginStatus");

  const sidebar = document.querySelector("#sidebar");
  const mobileToggle = document.querySelector("#mobileToggle");
  const breadcrumb = document.querySelector("#breadcrumb");
  const currentDate = document.querySelector("#currentDate");

  const notificationTrigger = document.querySelector("#notificationTrigger");
  const notificationPanel = document.querySelector("#notificationPanel");
  const markRead = document.querySelector("#markNotificationsRead");

  const titles = {
    dashboard: "Обзор",
    leads: "Мои заявки",
    clients: "Мои клиенты",
    projects: "Мои проекты",
    tasks: "Мои задачи",
    finance: "Мои финансы",
    chat: "Чат",
    contacts: "Контакты",
    profile: "Мой профиль"
  };

  let employee = null;
  let initialized = false;

  let chatThread = "team";
  let chatLastSeq = 0;
  let chatTimer = null;
  const chatSeenMessages = new Set();

  function getToken() {
    return sessionStorage.getItem(TOKEN_KEY);
  }

  function showLogin(message = "") {
    sessionStorage.removeItem(TOKEN_KEY);
    if (appShell) appShell.style.display = "none";
    if (authScreen) authScreen.style.display = "flex";
    if (loginStatus) loginStatus.textContent = message;
    if (passwordInput) passwordInput.value = "";
  }

  function showApp() {
    if (authScreen) authScreen.style.display = "none";
    if (appShell) appShell.style.display = "";
    initializeDashboard();
  }

  async function apiRequest(path, options = {}) {
    const response = await fetch(`${API}${path}`, {
      ...options,
      headers: {
        ...(options.headers || {}),
        Authorization: `Bearer ${getToken()}`
      }
    });

    if (response.status === 401) {
      showLogin("Сессия истекла. Войдите снова.");
      throw new Error("Сессия истекла");
    }

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || "Ошибка сервера");
    }

    return data;
  }

  async function checkSession() {
    const token = getToken();

    if (!token) {
      showLogin();
      return;
    }

    try {
      const data = await apiRequest("/api/employee/me");

      if (!data.authenticated) {
        showLogin("Войдите в систему.");
        return;
      }

      employee = data.employee || data.user || null;
      showApp();
    } catch (error) {
      console.error("Employee session:", error);
      if (getToken()) showLogin("Не удалось проверить сессию. Войдите снова.");
    }
  }

  loginForm?.addEventListener("submit", async event => {
    event.preventDefault();

    const email = emailInput.value.trim();
    const password = passwordInput.value;

    if (!email || !password) {
      loginStatus.textContent = "Введите почту и пароль.";
      return;
    }

    loginButton.disabled = true;
    loginButton.textContent = "ПРОВЕРКА...";
    loginStatus.textContent = "";

    try {
      const response = await fetch(`${API}/api/employee/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password })
      });

      const data = await response.json();

      if (!response.ok || !data.success || !data.token) {
        throw new Error(data.error || "Не удалось выполнить вход.");
      }

      sessionStorage.setItem(TOKEN_KEY, data.token);
      passwordInput.value = "";

      await checkSession();
    } catch (error) {
      loginStatus.textContent =
        error.message === "Failed to fetch"
          ? "Нет соединения с сервером. Проверьте интернет."
          : error.message;
    } finally {
      loginButton.disabled = false;
      loginButton.textContent = "ВОЙТИ В СИСТЕМУ ↗";
    }
  });

  function openPage(page) {
    if (!titles[page]) page = "dashboard";

    document.querySelectorAll(".page-section").forEach(section => {
      section.classList.toggle("active", section.id === `page-${page}`);
    });

    document.querySelectorAll(".nav-item").forEach(item => {
      item.classList.toggle("active", item.dataset.page === page);
    });

    if (breadcrumb) breadcrumb.textContent = titles[page];
    if (sidebar) sidebar.classList.remove("open");

    history.replaceState(null, "", `#${page}`);

    if (chatTimer && page !== "chat") {
      clearInterval(chatTimer);
      chatTimer = null;
    }

    if (page === "leads") {
      loadEmployeeLeads();
    }

    if (page === "chat") {
      loadEmployeeChat();
    }
  }

  async function loadEmployeeChat() {
    const panel = document.querySelector("#employeeChat");
    const threadsBox = document.querySelector("#employeeChatThreads");
    if (!panel || !threadsBox) return;

    try {
      const data = await apiRequest("/api/chat/threads");
      const threads = Array.isArray(data.threads) ? data.threads : [];

      if (!threads.length) {
        threadsBox.innerHTML = '<p class="employee-chat-loading">Нет доступных диалогов.</p>';
        return;
      }

      if (!threads.some(item => item.id === chatThread)) {
        chatThread = threads[0].id;
      }

      threadsBox.innerHTML = threads.map(item => `
        <button type="button"
          class="employee-chat-thread ${item.id === chatThread ? "active" : ""}"
          data-chat-thread="${escapeHTML(item.id)}">
          <span>${escapeHTML(item.title)}</span>
          <small>${item.kind === "team" ? "Общение команды" : "Личный диалог"}</small>
        </button>
      `).join("");

      threadsBox.querySelectorAll("[data-chat-thread]").forEach(button => {
        button.addEventListener("click", async () => {
          chatThread = button.dataset.chatThread;
          chatLastSeq = 0;
          chatSeenMessages.clear();

          threadsBox.querySelectorAll("[data-chat-thread]").forEach(item => {
            item.classList.toggle("active", item === button);
          });

          await loadEmployeeMessages(false);
        });
      });

      const form = document.querySelector("#employeeChatForm");
      const input = document.querySelector("#employeeChatText");

      if (form && !form.dataset.bound) {
        form.dataset.bound = "true";
        form.addEventListener("submit", async event => {
          event.preventDefault();
          const message = input.value.trim();
          if (!message) return;

          const submit = form.querySelector("button");
          submit.disabled = true;

          try {
            await apiRequest("/api/chat/send", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                threadId: chatThread,
                message
              })
            });

            input.value = "";
            await loadEmployeeMessages(true);
          } catch (error) {
            alert(error.message);
          } finally {
            submit.disabled = false;
          }
        });
      }

      await loadEmployeeMessages(false);

      if (chatTimer) clearInterval(chatTimer);
      chatTimer = setInterval(() => {
        if (location.hash === "#chat") {
          loadEmployeeMessages(true).catch(error => {
            console.error("Chat refresh:", error);
          });
        }
      }, 4500);

    } catch (error) {
      threadsBox.innerHTML = `
        <p class="employee-chat-error">${escapeHTML(error.message)}</p>
      `;
    }
  }

  async function loadEmployeeMessages(append = false) {
    const box = document.querySelector("#employeeChatMessages");
    if (!box) return;

    const params = new URLSearchParams({ thread: chatThread });
    if (append && chatLastSeq) {
      params.set("after", String(chatLastSeq));
    }

    const data = await apiRequest("/api/chat/messages?" + params.toString());

    if (!append) {
      box.innerHTML = "";
      chatSeenMessages.clear();
      chatLastSeq = 0;
    }

    for (const message of data.messages || []) {
      const seq = Number(message.seq) || 0;
      if (chatSeenMessages.has(message.id)) continue;

      chatSeenMessages.add(message.id);

      const article = document.createElement("article");
      article.className = "employee-chat-message" +
        (message.sender_id === employee?.id ? " mine" : "");

      article.innerHTML = `
        <small>${escapeHTML(message.sender_name)} · ${escapeHTML(message.created_at)}</small>
        <p>${escapeHTML(message.body)}</p>
      `;

      box.append(article);
      chatLastSeq = Math.max(chatLastSeq, seq);
    }

    if (!box.children.length) {
      box.innerHTML = '<p class="employee-chat-empty">Сообщений пока нет. Начните общение.</p>';
    }

    box.scrollTop = box.scrollHeight;

    await apiRequest("/api/chat/read", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ threadId: chatThread })
    });
  }

  function initializeDashboard() {
    if (initialized) return;
    initialized = true;

    document.querySelectorAll("[data-page]").forEach(button => {
      button.addEventListener("click", () => {
        openPage(button.dataset.page);
      });
    });

    mobileToggle?.addEventListener("click", () => {
      sidebar?.classList.toggle("open");
    });

    document.addEventListener("click", event => {
      if (
        window.innerWidth <= 760 &&
        sidebar?.classList.contains("open") &&
        !sidebar.contains(event.target) &&
        !mobileToggle?.contains(event.target)
      ) {
        sidebar.classList.remove("open");
      }

      if (
        notificationPanel &&
        notificationTrigger &&
        !notificationPanel.contains(event.target) &&
        !notificationTrigger.contains(event.target)
      ) {
        notificationPanel.hidden = true;
      }
    });

    notificationTrigger?.addEventListener("click", event => {
      event.stopPropagation();

      if (notificationPanel) {
        notificationPanel.hidden = !notificationPanel.hidden;
      }
    });

    markRead?.addEventListener("click", () => {
      const count = document.querySelector("#notificationCount");

      if (count) {
        count.textContent = "0";
        count.hidden = true;
      }

      if (notificationPanel) notificationPanel.hidden = true;
    });

    if (currentDate) {
      currentDate.textContent = new Intl.DateTimeFormat("ru-RU", {
        day: "numeric",
        month: "long",
        year: "numeric"
      }).format(new Date());
    }

    const initialPage = location.hash.replace("#", "");
    openPage(titles[initialPage] ? initialPage : "dashboard");

    renderProfile();
  }


  async function loadEmployeeLeads() {
    const list = document.querySelector("#employeeLeadsList");
    if (!list) return;

    list.innerHTML = `
      <div class="panel section-placeholder">
        <p>Загружаем ваши заявки...</p>
      </div>
    `;

    try {
      const data = await apiRequest("/api/employee/leads");
      renderEmployeeLeads(Array.isArray(data.leads) ? data.leads : []);
    } catch (error) {
      list.innerHTML = `
        <div class="panel section-placeholder">
          <h2>Не удалось загрузить заявки</h2>
          <p>${escapeHTML(error.message)}</p>
        </div>
      `;
    }
  }

  function renderEmployeeLeads(leads) {
    const list = document.querySelector("#employeeLeadsList");
    if (!list) return;

    if (!leads.length) {
      list.innerHTML = `
        <div class="panel section-placeholder">
          <div class="empty-icon">↗</div>
          <h2>Пока нет заявок</h2>
          <p>Назначенные вам заявки появятся здесь.</p>
        </div>
      `;
      return;
    }

    list.innerHTML = leads.map(lead => `
      <article class="lead-card">
        <div class="lead-card-top">
          <div>
            <span class="lead-number">ЗАЯВКА №${escapeHTML(lead.row)}</span>
            <h3>${escapeHTML(lead.name)}</h3>
          </div>
          <span class="lead-date">${escapeHTML(lead.date)}</span>
        </div>

        <div class="lead-details">
          <div>
            <span>Контакт</span>
            <strong>${escapeHTML(lead.contact)}</strong>
          </div>
          <div>
            <span>Платформа</span>
            <strong>${escapeHTML(lead.platform || "Не указана")}</strong>
          </div>
        </div>

        <div class="lead-task">
          <span>Описание задачи</span>
          <p>${escapeHTML(lead.task || "Описание не указано")}</p>
        </div>

        <div class="lead-card-bottom">
          <label>
            Статус заявки
            <strong>${escapeHTML(lead.status || "Не указан")}</strong>
          </label>
        </div>
      </article>
    `).join("");
  }

  let currentAvatarUrl = null;

  function renderProfile() {
    const section = document.querySelector("#page-profile");
    if (!section || !employee) return;

    const name =
      employee.name ||
      [employee.firstName, employee.lastName].filter(Boolean).join(" ") ||
      "Сотрудник";

    const email = employee.email || "Не указана";
    const phone = employee.phone || "Не указан";
    const position = employee.position || "Не указана";
    const hireDate = employee.hireDate || employee.hire_date || "";

    const initials = name.trim().split(/\s+/)
      .filter(Boolean).slice(0, 2)
      .map(part => part[0].toUpperCase()).join("") || "N";

    const formattedHireDate = hireDate
      ? new Date(hireDate).toLocaleDateString("ru-RU")
      : "Не указана";

    const setText = (selector, value) => {
      const element = section.querySelector(selector);
      if (element) element.textContent = value;
    };

    setText("#profileName", name);
    setText("#profileDetailName", name);
    setText("#profileEmail", email);
    setText("#profilePhone", phone);
    setText("#profilePosition", position);
    setText("#profileDetailPosition", position);
    setText("#profileHireDate", formattedHireDate);

    const avatarTargets = [
      section.querySelector("#profilePhoto"),
      document.querySelector("#sidebarAvatar"),
      document.querySelector("#topAvatar")
    ].filter(Boolean);

    function showInitials() {
  avatarTargets.forEach(el => {
    el.replaceChildren();
    el.textContent = initials;
  });
}

function showPhoto(url) {
  avatarTargets.forEach(el => {
    const img = document.createElement("img");
    img.src = url;
    img.alt = "Фото профиля";
    el.replaceChildren(img);
  });
}

let savedAvatarUrl = null;

async function loadAvatar() {
  try {
    const result = await apiRequest("/api/employee/avatar");

    if (result.hasAvatar && result.base64) {
      if (savedAvatarUrl) URL.revokeObjectURL(savedAvatarUrl);

      const binary = atob(result.base64);
      const bytes = new Uint8Array(binary.length);

      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }

      const blob = new Blob([bytes], {
        type: result.mimeType || "image/jpeg"
      });

      savedAvatarUrl = URL.createObjectURL(blob);
      showPhoto(savedAvatarUrl);
    } else {
      showInitials();
    }
  } catch (error) {
    console.error("AVATAR_LOAD_ERROR:", error);
  }
}

showInitials();
loadAvatar();

const input = section.querySelector("#avatarInput");
const deleteButton = section.querySelector("#deleteAvatar");
const status = section.querySelector("#avatarStatus");

if (input && !input.dataset.bound) {
  input.dataset.bound = "true";

  input.addEventListener("change", async () => {
    const file = input.files?.[0];
    if (!file) return;

    if (!/^image\/(jpeg|png|webp)$/i.test(file.type)) {
      status.textContent = "Выберите JPG, PNG или WEBP.";
      input.value = "";
      return;
    }

    if (file.size > 15 * 1024 * 1024) {
      status.textContent = "Файл больше 15 МБ.";
      input.value = "";
      return;
    }

    status.textContent = "Подготавливаем фотографию...";

    try {
      const imageUrl = URL.createObjectURL(file);
      const image = new Image();

      await new Promise((resolve, reject) => {
        image.onload = resolve;
        image.onerror = reject;
        image.src = imageUrl;
      });

      const canvas = document.createElement("canvas");
      const scale = Math.min(1, 512 / Math.max(image.width, image.height));

      canvas.width = Math.round(image.width * scale);
      canvas.height = Math.round(image.height * scale);

      const context = canvas.getContext("2d");
      context.drawImage(image, 0, 0, canvas.width, canvas.height);

      URL.revokeObjectURL(imageUrl);

      const blob = await new Promise(resolve =>
        canvas.toBlob(resolve, "image/jpeg", 0.8)
      );

      if (!blob) throw new Error("Не удалось обработать фотографию");

      const reader = new FileReader();
      const base64 = await new Promise((resolve, reject) => {
        reader.onload = () => resolve(reader.result.split(",")[1]);
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });

      status.textContent = "Сохраняем фотографию в Google Drive...";

      await apiRequest("/api/employee/avatar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mimeType: "image/jpeg",
          base64
        })
      });

      await loadAvatar();
      status.textContent = "Фотография успешно сохранена.";
    } catch (error) {
      console.error("AVATAR_UPLOAD_ERROR:", error);
      status.textContent = error.message || "Не удалось сохранить фотографию.";
    }

    input.value = "";
  });
}

if (deleteButton && !deleteButton.dataset.bound) {
  deleteButton.dataset.bound = "true";

  deleteButton.addEventListener("click", async () => {
    if (!confirm("Удалить фотографию профиля?")) return;

    status.textContent = "Удаляем фотографию...";

    try {
      await apiRequest("/api/employee/avatar/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({})
      });

      if (savedAvatarUrl) {
        URL.revokeObjectURL(savedAvatarUrl);
        savedAvatarUrl = null;
      }

      showInitials();
      status.textContent = "Фотография удалена.";
    } catch (error) {
      console.error("AVATAR_DELETE_ERROR:", error);
      status.textContent = error.message || "Не удалось удалить фотографию.";
    }
  });
}

    if (input && !input.dataset.bound) {
      input.dataset.bound = "true";

      input.addEventListener("change", () => {
        const file = input.files?.[0];
        if (!file) return;

        const allowedExtensions = /\.(jpe?g|png|webp|heic|heif)$/i;

        if (!allowedExtensions.test(file.name)) {
          status.textContent = "Выберите JPG, PNG, WEBP, HEIC или HEIF.";
          input.value = "";
          return;
        }

        if (file.size > 15 * 1024 * 1024) {
          status.textContent = "Файл больше 15 МБ. Выберите фотографию поменьше.";
          input.value = "";
          return;
        }

        const url = URL.createObjectURL(file);
        const testImage = new Image();

        testImage.onload = () => {
          if (currentAvatarUrl) URL.revokeObjectURL(currentAvatarUrl);
          currentAvatarUrl = url;
          showPhoto(url);
          status.textContent = "Предпросмотр готов. Пока фото хранится только в этом браузере.";
          input.value = "";
        };

        testImage.onerror = () => {
          URL.revokeObjectURL(url);
          status.textContent = "Браузер не смог открыть этот файл. HEIC/HEIF потребует конвертации в JPEG.";
          input.value = "";
        };

        testImage.src = url;
      });
    }

    if (deleteButton && !deleteButton.dataset.bound) {
      deleteButton.dataset.bound = "true";

      deleteButton.addEventListener("click", () => {
        if (currentAvatarUrl) {
          URL.revokeObjectURL(currentAvatarUrl);
          currentAvatarUrl = null;
        }
        showInitials();
        if (status) status.textContent = "Предпросмотр фотографии удалён.";
      });
    }

    const editButton = section.querySelector("#editProfileButton");
    const editForm = section.querySelector("#profileEditForm");
    const saveButton = section.querySelector("#saveProfileButton");
    const cancelButton = section.querySelector("#cancelProfileButton");
    const editStatus = section.querySelector("#profileEditStatus");
    const firstNameInput = section.querySelector("#editFirstName");
    const lastNameInput = section.querySelector("#editLastName");
    const phoneInput = section.querySelector("#editPhone");

    if (editButton && !editButton.dataset.bound) {
      editButton.dataset.bound = "true";
      editButton.addEventListener("click", () => {
        firstNameInput.value = employee.firstName || "";
        lastNameInput.value = employee.lastName || "";
        phoneInput.value = employee.phone || "";
        editStatus.textContent = "";
        editForm.hidden = false;
        editButton.hidden = true;
      });
    }

    if (cancelButton && !cancelButton.dataset.bound) {
      cancelButton.dataset.bound = "true";
      cancelButton.addEventListener("click", () => {
        editForm.hidden = true;
        editButton.hidden = false;
        editStatus.textContent = "";
      });
    }

    if (saveButton && !saveButton.dataset.bound) {
      saveButton.dataset.bound = "true";
      saveButton.addEventListener("click", async () => {
        const firstName = firstNameInput.value.trim();
        const lastName = lastNameInput.value.trim();
        const phone = phoneInput.value.trim();

        if (firstName.length < 2 || lastName.length < 2) {
          editStatus.textContent = "Имя и фамилия должны содержать минимум 2 символа.";
          return;
        }

        saveButton.disabled = true;
        editStatus.textContent = "Сохраняем изменения...";

        try {
          const result = await apiRequest("/api/employee/profile", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ firstName, lastName, phone })
          });

          employee.firstName = result.user.firstName;
          employee.lastName = result.user.lastName;
          employee.phone = result.user.phone;
          employee.name = [employee.firstName, employee.lastName].filter(Boolean).join(" ");

          editForm.hidden = true;
          editButton.hidden = false;
          renderProfile();
        } catch (error) {
          editStatus.textContent = error.message || "Не удалось сохранить изменения.";
        } finally {
          saveButton.disabled = false;
        }
      });
    }

  }

  function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;"
    })[char]);
  }

  checkSession();
});
