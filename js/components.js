export function createStatCard({ label, value, detail, icon, tone = "" }) {
  return `
    <article class="card stat-card">
      <div class="stat-card__top">
        <span class="stat-card__label">${label}</span>
        <span class="stat-card__icon ${tone}" aria-hidden="true">
          <i data-lucide="${icon}"></i>
        </span>
      </div>
      <strong class="stat-card__value">${value}</strong>
      <span class="stat-card__detail">${detail}</span>
    </article>
  `;
}

export function createEmptyState({ icon, title, description, actionLabel }) {
  return `
    <section class="card empty-state" aria-labelledby="empty-state-title">
      <div>
        <span class="empty-state__icon" aria-hidden="true"><i data-lucide="${icon}"></i></span>
        <h2 id="empty-state-title">${title}</h2>
        <p>${description}</p>
        ${actionLabel ? `<button class="button button--primary" type="button" data-demo-action>${actionLabel}</button>` : ""}
      </div>
    </section>
  `;
}

export function showToast(message, kind = "success") {
  const region = document.querySelector("#toast-region");
  const toast = document.createElement("div");
  toast.className = "toast";
  toast.setAttribute("role", "status");
  toast.innerHTML = `<i data-lucide="${kind === "success" ? "circle-check" : "circle-alert"}" aria-hidden="true"></i>`;
  const text = document.createElement("span");
  text.textContent = message;
  toast.append(text);
  region.append(toast);
  window.lucide?.createIcons();

  window.setTimeout(() => toast.remove(), 3500);
}

export function openModal(title, body) {
  const modal = document.querySelector("#app-modal");
  document.querySelector("#modal-title").textContent = title;
  document.querySelector("#modal-body").innerHTML = body;
  window.lucide?.createIcons();

  if (typeof modal.showModal === "function") {
    if (modal.open) modal.close();
    modal.showModal();
  }
}
