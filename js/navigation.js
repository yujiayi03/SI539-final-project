const pages = {
  dashboard: {
    title: "Dashboard",
    breadcrumb: "Overview",
  },
  tasks: {
    title: "My Tasks",
    breadcrumb: "Workspace",
  },
  planner: {
    title: "Weekly Planner",
    breadcrumb: "Schedule",
  },
};

function getPageFromHash() {
  const page = window.location.hash.replace("#", "");
  return Object.hasOwn(pages, page) ? page : "dashboard";
}

export function getCurrentPage() {
  return getPageFromHash();
}

export function setActivePage(pageName) {
  const page = pages[pageName] || pages.dashboard;
  document.querySelectorAll(".nav-link[data-page]").forEach((link) => {
    if (link.dataset.page === pageName) {
      link.setAttribute("aria-current", "page");
    } else {
      link.removeAttribute("aria-current");
    }
  });

  document.querySelector("#page-title").textContent = page.title;
  document.querySelector("#page-breadcrumb").textContent = page.breadcrumb;
  document.title = `${page.title} — Student Life Planner`;
}

export function initializeNavigation(onPageChange) {
  const shell = document.querySelector("#app-shell");
  const sidebar = document.querySelector("#sidebar");
  const backdrop = document.querySelector("#sidebar-backdrop");
  const mobileMenu = document.querySelector("#mobile-menu");
  const collapseButton = document.querySelector("#sidebar-collapse");

  const closeDrawer = () => {
    shell.classList.remove("drawer-open");
    backdrop.hidden = true;
    mobileMenu.setAttribute("aria-expanded", "false");
  };

  mobileMenu.addEventListener("click", () => {
    const isOpen = shell.classList.toggle("drawer-open");
    backdrop.hidden = !isOpen;
    mobileMenu.setAttribute("aria-expanded", String(isOpen));
    if (isOpen) {
      sidebar.querySelector(".nav-link[aria-current='page']")?.focus();
    }
  });

  backdrop.addEventListener("click", closeDrawer);

  collapseButton.addEventListener("click", () => {
    const isCollapsed = shell.classList.toggle("is-collapsed");
    collapseButton.setAttribute("aria-expanded", String(!isCollapsed));
    collapseButton.setAttribute("aria-label", isCollapsed ? "Expand sidebar" : "Collapse sidebar");
    collapseButton.innerHTML = `<i data-lucide="${isCollapsed ? "panel-left-open" : "panel-left-close"}"></i>`;
    window.lucide?.createIcons();
  });

  document.querySelectorAll(".nav-link[data-page]").forEach((link) => {
    link.addEventListener("click", () => {
      closeDrawer();
      onPageChange(getPageFromHash());
    });
  });

  window.addEventListener("hashchange", () => {
    closeDrawer();
    onPageChange(getPageFromHash());
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && shell.classList.contains("drawer-open")) {
      closeDrawer();
      mobileMenu.focus();
    }
  });

  onPageChange(getPageFromHash());
}
