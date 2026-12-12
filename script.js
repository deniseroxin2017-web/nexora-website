document.addEventListener("DOMContentLoaded", () => {

  // INTRO SCREEN
  const intro = document.createElement("div");
  intro.className = "nexora-intro";

  intro.innerHTML = `
    <div class="intro-glow"></div>
    <div class="intro-content">
      <div class="intro-logo">
        <span>N</span>
      </div>
      <div class="intro-name">NEXORA</div>
      <div class="intro-line"></div>
      <div class="intro-caption">YOUR BUSINESS WORKS SMARTER</div>
    </div>
    <div class="intro-counter">INITIALIZING <span>01</span></div>
  `;

  document.body.prepend(intro);
  document.body.classList.add("intro-active");

  setTimeout(() => {
    intro.classList.add("intro-finished");
    document.body.classList.remove("intro-active");
  }, 4200);

  setTimeout(() => {
    intro.remove();
  }, 5500);

  // SCROLL ANIMATIONS
  const elements = document.querySelectorAll(
    ".hero-content, .services article, .project, section h2, section .intro"
  );

  elements.forEach(element => element.classList.add("reveal"));

  const observer = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add("visible");
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.12 });

  elements.forEach(element => observer.observe(element));

});

// NEXORA CUSTOM CURSOR
if (window.matchMedia("(hover: hover) and (pointer: fine)").matches) {
  const cursor = document.createElement("div");
  cursor.className = "nexora-cursor";

  const cursorGlow = document.createElement("div");
  cursorGlow.className = "nexora-cursor-glow";

  document.body.append(cursorGlow, cursor);

  let mouseX = window.innerWidth / 2;
  let mouseY = window.innerHeight / 2;
  let glowX = mouseX;
  let glowY = mouseY;

  document.addEventListener("mousemove", (event) => {
    mouseX = event.clientX;
    mouseY = event.clientY;
  });

  function animateCursor() {
    cursor.style.transform =
      `translate3d(${mouseX}px, ${mouseY}px, 0) translate(-50%, -50%)`;

    glowX += (mouseX - glowX) * 0.075;
    glowY += (mouseY - glowY) * 0.075;

    cursorGlow.style.transform =
      `translate3d(${glowX}px, ${glowY}px, 0) translate(-50%, -50%)`;

    requestAnimationFrame(animateCursor);
  }

  animateCursor();

  document.addEventListener("mouseover", (event) => {
    if (event.target.closest("a, button, .services article")) {
      cursor.classList.add("cursor-hover");
      cursorGlow.classList.add("glow-hover");
    } else {
      cursor.classList.remove("cursor-hover");
      cursorGlow.classList.remove("glow-hover");
    }
  });
}

// NEXORA PARTICLE NETWORK
(() => {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  const canvas = document.createElement("canvas");
  canvas.className = "nexora-particles";
  document.body.prepend(canvas);

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    canvas.remove();
    return;
  }

  let width = 0;
  let height = 0;
  let particles = [];

  const mouse = { x: -1000, y: -1000 };

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    width = window.innerWidth;
    height = window.innerHeight;

    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = width + "px";
    canvas.style.height = height + "px";

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const count = Math.min(95, Math.max(35, Math.floor(width / 15)));

    particles = Array.from({ length: count }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      vx: (Math.random() - 0.5) * 0.22,
      vy: (Math.random() - 0.5) * 0.22,
      radius: Math.random() * 1.5 + 0.6
    }));
  }

  window.addEventListener("resize", resize);

  window.addEventListener("mousemove", (event) => {
    mouse.x = event.clientX;
    mouse.y = event.clientY;
  });

  window.addEventListener("mouseout", (event) => {
    if (!event.relatedTarget) {
      mouse.x = -1000;
      mouse.y = -1000;
    }
  });

  function animate() {
    ctx.clearRect(0, 0, width, height);

    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];

      p.x += p.vx;
      p.y += p.vy;

      if (p.x < 0 || p.x > width) p.vx *= -1;
      if (p.y < 0 || p.y > height) p.vy *= -1;

      const dx = mouse.x - p.x;
      const dy = mouse.y - p.y;
      const distance = Math.sqrt(dx * dx + dy * dy);

      if (distance < 130 && distance > 0) {
        p.x -= dx / distance * 0.12;
        p.y -= dy / distance * 0.12;
      }

      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(190, 130, 255, 0.75)";
      ctx.shadowBlur = 12;
      ctx.shadowColor = "#9146ff";
      ctx.fill();
      ctx.shadowBlur = 0;

      for (let j = i + 1; j < particles.length; j++) {
        const other = particles[j];
        const lx = p.x - other.x;
        const ly = p.y - other.y;
        const lineDistance = Math.sqrt(lx * lx + ly * ly);

        if (lineDistance < 115) {
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(other.x, other.y);
          ctx.strokeStyle =
            `rgba(150, 85, 255, ${0.16 * (1 - lineDistance / 115)})`;
          ctx.lineWidth = 0.7;
          ctx.stroke();
        }
      }
    }

    requestAnimationFrame(animate);
  }

  resize();
  animate();
})();

// NEXORA — Google Sheets application form
document.addEventListener("DOMContentLoaded", () => {
  const form = document.querySelector("#nexora-form");
  if (!form) return;

  form.addEventListener("submit", async (event) => {
    event.preventDefault();

    if (!form.reportValidity()) return;

    const data = new FormData(form);

    // Honeypot: защита от простого автоматического спама
    if (data.get("website")) return;

    const button = form.querySelector('button[type="submit"]');
    const status = document.querySelector("#form-status");

    button.disabled = true;
    button.textContent = "ОТПРАВЛЯЕМ...";

    status.textContent = "Отправляем вашу заявку...";

    const payload = new URLSearchParams({
      name: data.get("name"),
      contact: data.get("contact"),
      platform: data.get("platform"),
      task: data.get("task"),
      website: ""
    });

    try {
      await fetch(
        "https://script.google.com/macros/s/AKfycbyxlKw1TjncX6tkO2NzY7l3of7aDA3EvdGb9O_9XAEcjQXv6WvvTFEK3uOeFk2GqLjOWQ/exec",
        {
          method: "POST",
          mode: "no-cors",
          body: payload
        }
      );

      status.textContent =
        "Заявка отправлена! Спасибо. Мы свяжемся с вами.";

      form.reset();

    } catch (error) {
      console.error("NEXORA form error:", error);

      status.textContent =
        "Не удалось отправить заявку. Попробуйте ещё раз или напишите нам в Telegram.";
    } finally {
      button.disabled = false;
      button.textContent = "Отправить заявку ↗";
    }
  });
});

/* NEXORA — force page to start at the top */
if ("scrollRestoration" in history) {
  history.scrollRestoration = "manual";
}

function nexoraForceTop() {
  window.scrollTo(0, 0);
  document.documentElement.scrollTop = 0;
  document.body.scrollTop = 0;
}

window.addEventListener("load", () => {
  nexoraForceTop();
  requestAnimationFrame(nexoraForceTop);
  requestAnimationFrame(() => requestAnimationFrame(nexoraForceTop));
});

window.addEventListener("pageshow", () => {
  nexoraForceTop();
  requestAnimationFrame(nexoraForceTop);
});

// NEXORA MOBILE NAVIGATION
document.addEventListener("DOMContentLoaded", () => {
  const header = document.querySelector("header");
  const nav = header?.querySelector("nav");
  if (!header || !nav) return;

  if (header.querySelector(".mobile-menu-toggle")) return;

  const button = document.createElement("button");
  button.className = "mobile-menu-toggle";
  button.type = "button";
  button.setAttribute("aria-label", "Открыть меню");
  button.setAttribute("aria-expanded", "false");
  button.innerHTML = "<span></span><span></span><span></span>";

  nav.before(button);

  button.addEventListener("click", () => {
    const opened = header.classList.toggle("mobile-menu-open");
    button.setAttribute("aria-expanded", String(opened));
    button.setAttribute("aria-label", opened ? "Закрыть меню" : "Открыть меню");
  });

  nav.querySelectorAll("a").forEach(link => {
    link.addEventListener("click", () => {
      header.classList.remove("mobile-menu-open");
      button.setAttribute("aria-expanded", "false");
    });
  });
});
