/* =========================================================
   app.js
   Dashboard shell: sidebar toggle, expandable nav groups, and
   a minimal hash router. Only #reporting/soa renders a real
   page for now; every other route shows "Coming Soon".
   ========================================================= */

(() => {

  const ROUTE_LABELS = {
    "reporting/soa": { pill: "Reporting", title: "SOA Generator" },
    "patient-registration": { pill: "Patient Registration", title: "Patient Registration" },
    "payables": { pill: "Payables", title: "Payables" },
    "expenses": { pill: "Expenses", title: "Expenses" },
    "inventory": { pill: "Inventory", title: "Inventory" },
    "administration": { pill: "Administration", title: "Administration" }
  };

  const DEFAULT_ROUTE = "reporting/soa";

  function setActiveNav(route) {
    document.querySelectorAll(".nav-subitem, .nav-item[data-route]").forEach(el => {
      el.classList.toggle("active", el.dataset.route === route);
    });
  }

  function setBreadcrumb(route) {
    const meta = ROUTE_LABELS[route] || ROUTE_LABELS[DEFAULT_ROUTE];
    document.getElementById("breadcrumb").innerHTML =
      `${meta.pill} / <strong>${meta.title}</strong>`;
  }

  function renderRoute(route) {
    const isSoa = route === "reporting/soa";
    document.getElementById("view-reporting-soa").classList.toggle("active", isSoa);
    document.getElementById("view-coming-soon").classList.toggle("active", !isSoa);

    if (!isSoa) {
      const meta = ROUTE_LABELS[route] || { pill: "Module", title: "Coming Soon" };
      document.getElementById("comingSoonPill").textContent = meta.pill;
      document.getElementById("comingSoonTitle").textContent = meta.title;
      document.getElementById("comingSoonHeading").textContent = `${meta.title} is coming soon`;
    }

    setActiveNav(route);
    setBreadcrumb(route);
  }

  function handleHashChange() {
    let route = (location.hash || "").replace(/^#\/?/, "");
    if (!route || !(route in ROUTE_LABELS)) {
      route = DEFAULT_ROUTE;
    }
    renderRoute(route);
  }

  function initSidebarToggle() {
    const sidebar = document.getElementById("sidebar");
    document.getElementById("sidebarToggle").addEventListener("click", () => {
      sidebar.classList.toggle("collapsed");
    });
  }

  function initNavGroups() {
    document.querySelectorAll("[data-nav-toggle]").forEach(btn => {
      btn.addEventListener("click", () => {
        const key = btn.dataset.navToggle;
        const subitems = document.querySelector(`[data-nav-subitems="${key}"]`);
        const isOpen = subitems.classList.toggle("open");
        btn.classList.toggle("expanded", isOpen);
      });
    });
  }

  function initRouteLinks() {
    document.querySelectorAll("[data-route]").forEach(el => {
      el.addEventListener("click", () => {
        location.hash = "#" + el.dataset.route;
      });
    });
  }

  document.addEventListener("DOMContentLoaded", () => {
    initSidebarToggle();
    initNavGroups();
    initRouteLinks();

    window.addEventListener("hashchange", handleHashChange);
    handleHashChange();

    SoaGenerator.init();
  });

})();
