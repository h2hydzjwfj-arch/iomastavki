(function () {
  "use strict";

  const THEME_KEY = "ioma_clay_midnight_theme";
  const root = document.documentElement;
  const legacyThemeApi = window.IOMA_THEME;
  let currentTheme = "clay";

  root.classList.add("cm-shell");
  const homeBrand = document.querySelector(".topbar .brand");
  if (homeBrand && !homeBrand.hasAttribute("data-nav")) {
    homeBrand.setAttribute("data-nav", "home");
  }

  function readTheme() {
    try {
      const saved = window.localStorage.getItem(THEME_KEY);
      return saved === "midnight" || saved === "clay" ? saved : "clay";
    } catch (error) {
      console.warn("Could not read the saved theme preference.", error);
      return "clay";
    }
  }

  function saveTheme(theme) {
    try {
      window.localStorage.setItem(THEME_KEY, theme);
      return true;
    } catch (error) {
      console.warn("Could not save the theme preference.", error);
      return false;
    }
  }

  function syncThemeControls(theme) {
    const label = theme === "midnight" ? "Полночь" : "Глина";
    const next = theme === "midnight" ? "Глина" : "Полночь";
    ["v3theme", "themeToggleButton"].forEach(function (id) {
      const button = document.getElementById(id);
      if (!button) return;
      if (id === "themeToggleButton") {
        const icon = button.querySelector("#themeIcon");
        if (icon) icon.textContent = theme === "midnight" ? "☾" : "☀";
      } else if (!button.querySelector("svg")) {
        button.textContent = label;
      }
      button.setAttribute("aria-label", "Переключить тему на «" + next + "»");
      button.setAttribute("aria-pressed", String(theme === "midnight"));
    });
  }

  function applyTheme(theme) {
    currentTheme = theme === "midnight" ? "midnight" : "clay";
    root.dataset.theme = currentTheme;
    root.dataset.iomaTheme = currentTheme === "midnight" ? "dark" : "light";
    root.classList.toggle("ioma-theme-dark", currentTheme === "midnight");

    if (document.body) {
      document.body.classList.toggle("night", currentTheme === "midnight");
      document.body.classList.toggle("manual-dark", currentTheme === "midnight");
      document.body.classList.toggle("manual-light", currentTheme === "clay");
    }

    const themeColor = document.querySelector('meta[name="theme-color"]');
    if (themeColor) {
      themeColor.setAttribute("content", currentTheme === "midnight" ? "#0F1419" : "#F6F3EE");
    }

    syncThemeControls(currentTheme);
  }

  function setTheme(theme, persist) {
    const next = theme === "dark" || theme === "midnight" ? "midnight" : "clay";
    if (persist !== false && !saveTheme(next)) {
      console.warn("The selected theme will not persist after this page is closed.");
    }
    applyTheme(next);

    if (legacyThemeApi && typeof legacyThemeApi.set === "function") {
      try {
        legacyThemeApi.set(next === "midnight" ? "dark" : "light");
        applyTheme(next);
      } catch (error) {
        console.error("Could not synchronize the legacy theme API.", error);
      }
    }
  }

  function toggleTheme() {
    setTheme(currentTheme === "midnight" ? "clay" : "midnight");
  }

  window.IOMA_THEME = {
    set: setTheme,
    toggle: toggleTheme,
    current: function () {
      return currentTheme === "midnight" ? "dark" : "light";
    }
  };

  applyTheme(readTheme());

  document.addEventListener(
    "click",
    function (event) {
      const target = event.target instanceof Element ? event.target : null;
      const button = target && target.closest("#v3theme, #themeToggleButton");
      if (!button) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      toggleTheme();
    },
    true
  );

  function makeElement(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text) element.textContent = text;
    return element;
  }

  function removePreviousShellSections(home) {
    home
      .querySelectorAll(".clay-hero-intro, .clay-benefits, .clay-steps, .clay-steps-title")
      .forEach(function (element) {
        element.remove();
      });
  }

  function mountHomeSections() {
    const home = document.getElementById("homeView");
    const hx = document.getElementById("hx");
    const card = hx && hx.querySelector(".hx-in");
    if (!home || !hx || !card) return;

    removePreviousShellSections(home);

    if (!hx.querySelector(".cm-hero-header")) {
      const hero = makeElement("section", "cm-hero-header");
      hero.setAttribute("aria-label", "Расчёт доставки из Китая");
      hero.appendChild(
        makeElement("div", "cm-hero-badge", "Международная логистика · Китай → Россия")
      );
      hero.appendChild(
        makeElement("h1", "", "Точный расчёт доставки и таможни из Китая за 30 секунд")
      );
      hero.appendChild(
        makeElement(
          "p",
          "",
          "Загрузите инвойс и упаковочный лист или укажите параметры груза — система сама определит коды ТН ВЭД, пошлины и сформирует готовое КП."
        )
      );
      card.before(hero);
    }

    if (!hx.querySelector(".cm-trust-strip")) {
      const trust = makeElement("section", "cm-trust-strip");
      trust.setAttribute("aria-label", "Преимущества расчёта");
      [
        ["30 секунд", "на разбор инвойса и предварительный расчёт стоимости"],
        ["4 вида транспорта", "авто, ЖД, море и авиа в одном окне с реальными сроками"],
        ["ТН ВЭД и Честный знак", "автоматическая проверка ставок пошлин, НДС и маркировки"]
      ].forEach(function (item) {
        const block = makeElement("article", "cm-trust-card");
        block.appendChild(makeElement("strong", "", item[0]));
        block.appendChild(makeElement("span", "", item[1]));
        trust.appendChild(block);
      });
      card.after(trust);
    }

    let section = hx.querySelector(".cm-section");
    if (!section) {
      section = makeElement("section", "cm-section");
      section.setAttribute("aria-label", "Этапы доставки");
      section.appendChild(makeElement("h2", "", "Как проходит доставка"));
      const grid = makeElement("div", "cm-steps-grid");
      [
        "Поставщик в Китае",
        "Склад консолидации",
        "Таможня и граница",
        "Ваш склад в РФ"
      ].forEach(function (title, index) {
        const step = makeElement("article", "cm-step-card");
        step.appendChild(
          makeElement("div", "cm-step-number", String(index + 1).padStart(2, "0"))
        );
        step.appendChild(makeElement("strong", "", title));
        grid.appendChild(step);
      });
      section.appendChild(grid);
    }

    const trust = hx.querySelector(".cm-trust-strip");
    if (section.parentElement !== hx) hx.appendChild(section);
    if (trust && trust.nextElementSibling !== section) trust.after(section);

    const footer = hx.querySelector("footer.rt-links");
    if (footer && footer.parentElement !== hx) hx.appendChild(footer);
    if (footer && footer.previousElementSibling !== section) section.after(footer);
  }

  function arrangeTabs() {
    const tabs = document.querySelector(".rt-tabs");
    const invoice = document.getElementById("invoiceTab");
    const shipping = document.getElementById("shippingTab");
    const tracking = document.getElementById("trackingTab");
    if (!tabs || !invoice || !shipping) return;

    if (invoice.parentElement === tabs && shipping.parentElement === tabs) {
      tabs.insertBefore(invoice, shipping);
    }
    if (tracking && tracking.parentElement !== tabs) {
      tabs.appendChild(tracking);
    }

    if (tracking) {
      tracking.setAttribute("role", "tab");
      tracking.setAttribute("aria-controls", "frTracking");
      if (!tracking.hasAttribute("aria-selected")) tracking.setAttribute("aria-selected", "false");
      if (!tracking.hasAttribute("tabindex")) tracking.tabIndex = -1;
    }

    invoice.click();
    if (invoice.getAttribute("aria-selected") !== "true") {
      invoice.setAttribute("aria-selected", "true");
      invoice.tabIndex = 0;
      shipping.setAttribute("aria-selected", "false");
      shipping.tabIndex = -1;
      if (tracking) {
        tracking.setAttribute("aria-selected", "false");
        tracking.tabIndex = -1;
      }
      const quotePanel = document.getElementById("rtQuote");
      const invoicePanel = document.getElementById("frDocs");
      const trackingPanel = document.getElementById("frTracking");
      if (quotePanel) quotePanel.hidden = true;
      if (invoicePanel) invoicePanel.hidden = false;
      if (trackingPanel) trackingPanel.hidden = true;
    }
  }

  function closeLayer(layer) {
    layer.classList.remove("open");
    if (layer.hasAttribute("aria-hidden")) layer.setAttribute("aria-hidden", "true");
    if (!document.querySelector(".view-layer.open") && document.body) {
      document.body.classList.remove("view-open");
    }
  }

  function bindLayerBackdrop(layer) {
    if (layer.dataset.cmBackdropBound === "true") return;
    layer.dataset.cmBackdropBound = "true";
    const closeOnBackdrop = function (event) {
      if (event.target === layer) closeLayer(layer);
    };
    layer.addEventListener("pointerdown", closeOnBackdrop, true);
    layer.addEventListener("click", closeOnBackdrop, true);
  }

  function installModalControls() {
    document.querySelectorAll(".view-layer").forEach(bindLayerBackdrop);
    new MutationObserver(function (records) {
      records.forEach(function (record) {
        record.addedNodes.forEach(function (node) {
          if (!(node instanceof Element)) return;
          if (node.matches(".view-layer")) bindLayerBackdrop(node);
          node.querySelectorAll(".view-layer").forEach(bindLayerBackdrop);
        });
      });
    }).observe(document.body, { childList: true, subtree: true });

    document.addEventListener(
      "click",
      function (event) {
        const target = event.target instanceof Element ? event.target : null;
        if (!target) return;
        const dialog = target.closest("dialog[open]");
        if (dialog) {
          const closeButton = target.closest(
            "[data-close], .view-close, .modal-close, [aria-label='Закрыть']"
          );
          const button = target.closest("button");
          const isXButton =
            button && (button.textContent.trim() === "×" || button.textContent.trim() === "✕");
          if (target === dialog || closeButton || isXButton) {
            dialog.close();
            if (
              !document.querySelector(".view-layer.open, dialog[open]") &&
              document.body
            ) {
              document.body.classList.remove("view-open");
            }
          }
          return;
        }

        const layer = target.closest(".view-layer.open");
        if (!layer) return;

        const closeButton = target.closest(
          "[data-close-view], [data-close], .view-close, .modal-close, [aria-label='Закрыть']"
        );
        const textButton = target.closest("button");
        const isXButton =
          textButton &&
          (textButton.textContent.trim() === "×" || textButton.textContent.trim() === "✕");
        const panel =
          layer.querySelector(
            ":scope > .calculator-card, :scope > .directory-panel, :scope > .assistant-shell, :scope > .customs-shell, :scope > .article-shell, :scope > .pg-shell, :scope > .v3p-narrow, :scope > .v3p-wide, :scope > .agent-import-shell"
          ) || layer.querySelector(":scope > *");
        const outsidePanel = panel && !panel.contains(target);

        if (target === layer || outsidePanel || closeButton || isXButton) {
          closeLayer(layer);
        }
      },
      true
    );

    document.addEventListener(
      "keydown",
      function (event) {
        if (event.key !== "Escape") return;
        event.preventDefault();
        document.querySelectorAll(".view-layer.open").forEach(closeLayer);
        document.querySelectorAll("dialog[open]").forEach(function (dialog) {
          dialog.close();
        });
        if (document.body) document.body.classList.remove("view-open");
      },
      true
    );
  }

  function initializeShell() {
    syncThemeControls(currentTheme);
    mountHomeSections();
    arrangeTabs();
    installModalControls();
  }

  if (document.readyState !== "complete") {
    document.addEventListener("DOMContentLoaded", initializeShell, { once: true });
  } else {
    initializeShell();
  }
})();
