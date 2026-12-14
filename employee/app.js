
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

    if (page === "leads") {
      loadEmployeeLeads();
    }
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

  function renderProfile() {
    const section = document.querySelector("#page-profile");
    if (!section || !employee) return;

    const name =
      employee.name ||
      [employee.firstName, employee.lastName].filter(Boolean).join(" ") ||
      "Сотрудник";

    const email = employee.email || "";

    const placeholder = section.querySelector(".section-placeholder");
    if (!placeholder) return;

    placeholder.innerHTML = `
      <div class="profile-information">
        <h2>Мой профиль</h2>
        <p><strong>Имя:</strong> ${escapeHTML(name)}</p>
        <p><strong>Почта:</strong> ${escapeHTML(email)}</p>
        <p><strong>Роль:</strong> Сотрудник NEXORA</p>
        <p class="profile-note">
          Изменение личных данных будет доступно после подключения профиля к серверу.
        </p>
      </div>
    `;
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
