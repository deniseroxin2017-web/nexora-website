document.addEventListener("DOMContentLoaded", () => {
  const API = "https://nexora-control-api.deniseroxin2017.workers.dev";

  const authScreen = document.querySelector("#authScreen");
  const appShell = document.querySelector("#appShell");
  const loginForm = document.querySelector("#loginForm");
  const passwordInput = document.querySelector("#adminPassword");
  const loginButton = document.querySelector("#loginButton");
  const loginStatus = document.querySelector("#loginStatus");

  const titles = {
    dashboard: "Обзор",
    leads: "Заявки",
    employees: "Сотрудники",
    clients: "Клиенты",
    projects: "Проекты",
    finance: "Финансы",
    bots: "Мои боты",
    settings: "Настройки",
    board: "Канбан заявок", team: "Команда", chat: "Чат команды"
  };

  const statuses = ["Новая", "В работе", "Завершена", "Отменена"];

  let leads = [];
let activeEmployees = [];
  let initialized = false;

  function getToken() {
    return sessionStorage.getItem("nexora_token");
  }

  function showLogin(message = "") {
    sessionStorage.removeItem("nexora_token");
    appShell.style.display = "none";
    authScreen.style.display = "flex";
    loginStatus.textContent = message;
    passwordInput.value = "";
  }

  function showApp() {
    authScreen.style.display = "none";
    appShell.style.display = "";
    initializeDashboard();
  }

  async function checkSession(token) {
    const response = await fetch(`${API}/api/me`, {
      headers: { Authorization: `Bearer ${token}` }
    });

    if (!response.ok) return false;

    const data = await response.json();
    return data.authenticated === true;
  }

  loginForm.addEventListener("submit", async event => {
    event.preventDefault();

    const password = passwordInput.value;
    if (!password) return;

    loginButton.disabled = true;
    loginButton.textContent = "ПРОВЕРКА...";
    loginStatus.textContent = "";

    try {
      const response = await fetch(`${API}/api/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password })
      });

      const data = await response.json();

      if (!response.ok || !data.success || !data.token) {
        throw new Error(data.error || "Не удалось выполнить вход");
      }

      sessionStorage.setItem("nexora_token", data.token);
      passwordInput.value = "";
      showApp();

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

  function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;"
    })[char]);
  }

  function initializeDashboard() {
    if (initialized) return;
    initialized = true;

    const sidebar = document.querySelector("#sidebar");
    const toggle = document.querySelector("#mobileToggle");
    const breadcrumb = document.querySelector("#breadcrumb");

    function openPage(page) {
      if (!titles[page]) page = "dashboard";

      document.querySelectorAll(".page-section").forEach(section => {
        section.classList.toggle("active", section.id === `page-${page}`);
      });

      document.querySelectorAll(".nav-item").forEach(item => {
        item.classList.toggle("active", item.dataset.page === page);
      });

      breadcrumb.textContent = titles[page];
      sidebar.classList.remove("open");
      history.replaceState(null, "", `#${page}`);
      window.dispatchEvent(new CustomEvent("nexora:page", { detail: page }));

      if (page === "leads") loadLeads();
      if (page === "employees") loadEmployees();
    }

    document.querySelectorAll("[data-page]").forEach(button => {
      button.addEventListener("click", () => {
        openPage(button.dataset.page);
      });
    });

    toggle.addEventListener("click", () => {
      sidebar.classList.toggle("open");
    });

    document.addEventListener("click", event => {
      if (
        window.innerWidth <= 760 &&
        sidebar.classList.contains("open") &&
        !sidebar.contains(event.target) &&
        !toggle.contains(event.target)
      ) {
        sidebar.classList.remove("open");
      }
    });

    const date = new Intl.DateTimeFormat("ru-RU", {
      day: "numeric",
      month: "long",
      year: "numeric"
    }).format(new Date());

    document.querySelector("#currentDate").textContent = date;

    createLeadsInterface();

    document.querySelector("#enablePushButton")?.addEventListener(
      "click", enablePushNotifications
    );
    document.querySelector("#testPushButton")?.addEventListener(
      "click", sendTestPush
    );

    const initialPage = location.hash.replace("#", "");
    openPage(titles[initialPage] ? initialPage : "dashboard");
  }


  async function loadEmployees() {
    const container = document.querySelector("#employeesContent");
    if (!container) return;

    container.innerHTML = `
      <div class="leads-toolbar">
        <div>
          <h2>Заявки на регистрацию</h2>
          <p>Проверка и подтверждение новых сотрудников</p>
        </div>
        <button type="button" class="leads-refresh" id="refreshEmployees">
          ↻ Обновить
        </button>
      </div>
      <div id="employeesList">Загрузка сотрудников...</div>
    `;

    document.querySelector("#refreshEmployees").addEventListener(
      "click",
      loadEmployees
    );

    const list = document.querySelector("#employeesList");

    try {
      const response = await fetch(`${API}/api/employees/pending`, {
        headers: { Authorization: `Bearer ${getToken()}` }
      });

      const data = await response.json();

      if (response.status === 401) {
        showLogin("Сессия истекла. Войдите снова.");
        return;
      }

      if (!response.ok || !data.success) {
        throw new Error(data.error || "Не удалось загрузить сотрудников");
      }

      const employees = data.employees || [];

      if (employees.length === 0) {
        list.innerHTML = `
          <div class="panel section-placeholder">
            <h2>Новых заявок нет</h2>
            <p>Когда кто-нибудь зарегистрируется, заявка появится здесь.</p>
          </div>
        `;
        return;
      }

      list.innerHTML = employees.map(employee => `
        <article class="panel employee-card">
          <div class="employee-info">
            <h3>${escapeHTML(employee.first_name)} ${escapeHTML(employee.last_name)}</h3>
            <p>${escapeHTML(employee.email)}</p>
            <p>${escapeHTML(employee.phone || "Телефон не указан")}</p>
            <small>Регистрация: ${escapeHTML(employee.created_at)}</small>
          </div>
          <div class="employee-actions">
            <button type="button" class="employee-approve"
              data-user-id="${escapeHTML(employee.id)}"
              data-status="active">
              Подтвердить
            </button>
            <button type="button" class="employee-reject"
              data-user-id="${escapeHTML(employee.id)}"
              data-status="rejected">
              Отклонить
            </button>
          </div>
        </article>
      `).join("");

      list.querySelectorAll("[data-user-id]").forEach(button => {
        button.addEventListener("click", () => {
          updateEmployeeStatus(
            button.dataset.userId,
            button.dataset.status,
            button
          );
        });
      });

    } catch (error) {
      list.innerHTML = `
        <div class="panel section-placeholder">
          <h2>Ошибка загрузки</h2>
          <p>${escapeHTML(error.message)}</p>
        </div>
      `;
    }
  }

  async function updateEmployeeStatus(userId, status, button) {
    const action = status === "active" ? "подтвердить" : "отклонить";

    if (!confirm(`Вы действительно хотите ${action} регистрацию сотрудника?`)) {
      return;
    }

    button.disabled = true;

    try {
      const response = await fetch(`${API}/api/employees/status`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${getToken()}`
        },
        body: JSON.stringify({ userId, status })
      });

      const data = await response.json();

      if (response.status === 401) {
        showLogin("Сессия истекла. Войдите снова.");
        return;
      }

      if (!response.ok || !data.success) {
        throw new Error(data.error || "Не удалось изменить статус");
      }

      await loadEmployees();

    } catch (error) {
      alert(error.message);
      button.disabled = false;
    }
  }

  function createLeadsInterface() {
    const section = document.querySelector("#page-leads");
    const placeholder = section.querySelector(".section-placeholder");

    placeholder.innerHTML = `
      <div class="leads-toolbar">
        <div>
          <h2>Входящие обращения</h2>
          <p>Заявки с сайта NEXORA</p>
        </div>

        <button type="button" class="leads-refresh" id="refreshLeads">
          ↻ Обновить
        </button>
      </div>

      <div class="leads-summary" id="leadsSummary">
        <div><span>Всего заявок</span><strong>—</strong></div>
        <div><span>Новые</span><strong>—</strong></div>
        <div><span>В работе</span><strong>—</strong></div>
      </div>

      <div class="leads-filters">
        <label for="leadsStatusFilter">Фильтр по статусу</label>
        <select id="leadsStatusFilter">
          <option value="Все">Все заявки</option>
          ${statuses.map(status =>
            `<option value="${status}">${status}</option>`
          ).join("")}
        </select>
      </div>

      <p class="leads-message" id="leadsMessage">
        Загружаем заявки...
      </p>

      <div class="leads-list" id="leadsList"></div>
    `;

    document.querySelector("#refreshLeads").addEventListener("click", loadLeads);

    document.querySelector("#leadsStatusFilter").addEventListener("change", renderLeads);

    document.querySelector("#leadsList").addEventListener("change", updateLeadStatus);
document.querySelector("#leadsList").addEventListener("click", assignLead);
  }
  async function loadActiveEmployees() {
    try {
      const response = await fetch(`${API}/api/employees/active`, {
        headers: {
          Authorization: `Bearer ${getToken()}`
        }
      });

      if (!response.ok) {
        throw new Error("Не удалось загрузить сотрудников");
      }

      const data = await response.json();
      activeEmployees = Array.isArray(data.employees)
        ? data.employees
        : [];
    } catch (error) {
      console.error("NEXORA employees error:", error);
      activeEmployees = [];
    }
  }
  async function loadLeads() {
    const message = document.querySelector("#leadsMessage");
    const list = document.querySelector("#leadsList");

    message.textContent = "Загружаем заявки...";
    list.innerHTML = "";

    try {
      const response = await fetch(`${API}/api/leads`, {
        headers: {
          Authorization: `Bearer ${getToken()}`
        }
      });

      if (response.status === 401) {
        showLogin("Сессия истекла. Войдите снова.");
        return;
      }

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Ошибка загрузки заявок");
      }
await loadActiveEmployees();
      leads = Array.isArray(data.leads) ? data.leads : [];

      renderLeads();

      message.textContent = leads.length
        ? `Загружено заявок: ${leads.length}`
        : "Пока заявок нет.";

    } catch (error) {
      console.error("NEXORA leads error:", error);
      message.textContent = error.message || "Не удалось загрузить заявки.";
    }
  }

  function renderLeads() {
    const list = document.querySelector("#leadsList");
    const filter = document.querySelector("#leadsStatusFilter").value;

    const fresh = leads.filter(lead => lead.status === "Новая").length;
    const inProgress = leads.filter(lead => lead.status === "В работе").length;

    document.querySelector("#leadsSummary").innerHTML = `
      <div><span>Всего заявок</span><strong>${leads.length}</strong></div>
      <div><span>Новые</span><strong>${fresh}</strong></div>
      <div><span>В работе</span><strong>${inProgress}</strong></div>
    `;

    const visibleLeads = filter === "Все"
      ? leads
      : leads.filter(lead => lead.status === filter);

    if (!visibleLeads.length) {
      list.innerHTML = `<p class="leads-empty">Заявок с таким статусом пока нет.</p>`;
      return;
    }

    list.innerHTML = visibleLeads.map(lead => `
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
          <p>${escapeHTML(lead.task)}</p>
        </div>

        <div class="lead-card-bottom">
          <label>
            Статус заявки
            <select class="lead-status" data-row="${Number(lead.row)}">
              ${statuses.map(status => `
                <option value="${status}" ${lead.status === status ? "selected" : ""}>
                  ${status}
                </option>
              `).join("")}
            </select>
          </label>
                </div>

        <div class="lead-assignment">
          <label>
            Ответственный сотрудник
            <select class="lead-employee" data-row="${Number(lead.row)}">
              <option value="">Не назначен</option>
              ${activeEmployees.map(employee => `
                <option value="${escapeHTML(employee.id)}"
                  ${lead.employee_id === employee.id ? "selected" : ""}>
                  ${escapeHTML(employee.first_name)} ${escapeHTML(employee.last_name)}
                </option>
              `).join("")}
            </select>
          </label>
          <button class="assign-lead-button" data-row="${Number(lead.row)}">
            Назначить
          </button>
        </div>
      </article>
    `).join("");
  }
  async function assignLead(event) {
    const button = event.target.closest(".assign-lead-button");
    if (!button) return;

    const row = Number(button.dataset.row);
    const select = document.querySelector(
      `.lead-employee[data-row="${row}"]`
    );

    if (!select) return;

    const employeeId = select.value;

    button.disabled = true;
    button.textContent = "Сохраняем...";

    try {
      const response = await fetch(`${API}/api/leads/assign`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${getToken()}`
        },
        body: JSON.stringify({ row, employeeId })
      });

      const data = await response.json();

      if (response.status === 401) {
        showLogin("Сессия истекла. Войдите снова.");
        return;
      }

      if (!response.ok || !data.success) {
        throw new Error(data.error || "Не удалось назначить заявку.");
      }

      const lead = leads.find(item => Number(item.row) === row);
      if (lead) {
        lead.employee_id = employeeId;
      }

      button.textContent = employeeId ? "Назначено" : "Назначение снято";
    } catch (error) {
      alert(error.message || "Ошибка назначения.");
      button.textContent = "Сохранить";
    } finally {
      button.disabled = false;
    }
  }
  async function updateLeadStatus(event) {
    const select = event.target.closest(".lead-status");
    if (!select) return;

    const row = Number(select.dataset.row);
    const newStatus = select.value;
    const lead = leads.find(item => Number(item.row) === row);

    if (!lead) return;

    const oldStatus = lead.status;
    select.disabled = true;

    try {
      const response = await fetch(`${API}/api/leads/status`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${getToken()}`
        },
        body: JSON.stringify({
          row,
          status: newStatus
        })
      });

      const data = await response.json();

      if (response.status === 401) {
        showLogin("Сессия истекла. Войдите снова.");
        return;
      }

      if (!response.ok || !data.success) {
        throw new Error(data.error || "Не удалось изменить статус");
      }

      lead.status = newStatus;
      renderLeads();

    } catch (error) {
      select.value = oldStatus;
      alert(error.message || "Ошибка изменения статуса");
    } finally {
      select.disabled = false;
    }
  }


  function urlBase64ToUint8Array(base64String) {
    const padding = "=".repeat((4 - base64String.length % 4) % 4);
    const base64 = (base64String + padding)
      .replace(/-/g, "+")
      .replace(/_/g, "/");
    const raw = atob(base64);
    return Uint8Array.from(raw, char => char.charCodeAt(0));
  }

  function setPushStatus(message) {
    const status = document.querySelector("#pushStatus");
    if (status) status.textContent = message;
  }

  async function enablePushNotifications() {
    const button = document.querySelector("#enablePushButton");
    if (button) button.disabled = true;
    setPushStatus("Подключаем уведомления...");

    try {
      if (!getToken()) throw new Error("Сначала войдите в панель владельца.");
      if (!window.isSecureContext) throw new Error("Для уведомлений нужен HTTPS.");
      if (!("Notification" in window) || !("serviceWorker" in navigator) || !("PushManager" in window)) {
        throw new Error("Браузер не поддерживает push-уведомления.");
      }

      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        throw new Error("Разрешение на уведомления не выдано.");
      }

      const keyResponse = await fetch(`${API}/api/push/public-key`);
      const keyData = await keyResponse.json();

      if (!keyResponse.ok || !keyData.success || !keyData.publicKey) {
        throw new Error(keyData.error || "Не удалось получить публичный ключ.");
      }

      const registration = await navigator.serviceWorker.ready;
      let subscription = await registration.pushManager.getSubscription();

      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(keyData.publicKey)
        });
      }

      const response = await fetch(`${API}/api/push/subscribe`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${getToken()}`
        },
        body: JSON.stringify(subscription.toJSON())
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.error || "Не удалось сохранить подписку.");
      }

      setPushStatus("Уведомления подключены на этом устройстве.");
      if (button) button.textContent = "Уведомления включены";

    } catch (error) {
      console.error("Push subscription error:", error);
      setPushStatus(error.message || "Не удалось подключить уведомления.");
    } finally {
      if (button) button.disabled = false;
    }
  }

  async function sendTestPush() {
    const button = document.querySelector("#testPushButton");
    if (button) button.disabled = true;
    setPushStatus("Отправляем тестовое уведомление...");

    try {
      const response = await fetch(`${API}/api/push/test`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${getToken()}`
        }
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.error || "Не удалось отправить тестовое уведомление.");
      }

      setPushStatus("Тест отправлен. Проверьте устройство.");

    } catch (error) {
      console.error("Push test error:", error);
      setPushStatus(error.message || "Ошибка отправки тестового уведомления.");
    } finally {
      if (button) button.disabled = false;
    }
  }

  async function start() {
    const token = getToken();

    if (token) {
      try {
        if (await checkSession(token)) {
          showApp();
          return;
        }
      } catch (error) {
        console.error("Session check failed:", error);
      }
    }

    showLogin();
  }

  start();
});
