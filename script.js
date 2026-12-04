(function () {
  "use strict";

  var nav = document.getElementById("nav");
  var navLinks = document.getElementById("navLinks");
  var navToggle = document.getElementById("navToggle");
  var toTop = document.getElementById("toTop");
  var links = Array.prototype.slice.call(document.querySelectorAll(".nav__link"));
  var sections = links
    .map(function (l) {
      var id = l.getAttribute("href");
      return id && id.charAt(0) === "#" ? document.querySelector(id) : null;
    })
    .filter(Boolean);

  /* ---------- 导航滚动状态 ---------- */
  function onScroll() {
    var y = window.scrollY || window.pageYOffset;
    nav.classList.toggle("is-scrolled", y > 20);
    toTop.classList.toggle("is-visible", y > 600);
    updateActiveLink(y);
  }

  /* ---------- 当前激活导航 ---------- */
  function updateActiveLink(y) {
    var current = sections[0];
    var offset = 120;
    for (var i = 0; i < sections.length; i++) {
      if (sections[i].offsetTop - offset <= y) {
        current = sections[i];
      }
    }
    links.forEach(function (l) {
      l.classList.toggle(
        "is-active",
        l.getAttribute("href") === "#" + (current ? current.id : "")
      );
    });
  }

  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  /* ---------- 移动端菜单 ---------- */
  navToggle.addEventListener("click", function () {
    var open = navLinks.classList.toggle("is-open");
    navToggle.classList.toggle("is-open", open);
    navToggle.setAttribute("aria-expanded", open ? "true" : "false");
    navToggle.setAttribute("aria-label", open ? "关闭菜单" : "打开菜单");
  });

  navLinks.addEventListener("click", function (e) {
    if (e.target.closest(".nav__link")) {
      navLinks.classList.remove("is-open");
      navToggle.classList.remove("is-open");
      navToggle.setAttribute("aria-expanded", "false");
    }
  });

  /* ---------- 回到顶部 ---------- */
  toTop.addEventListener("click", function () {
    window.scrollTo({ top: 0, behavior: "smooth" });
  });

  /* ---------- 滚动揭示 ---------- */
  var revealEls = document.querySelectorAll("[data-reveal]");
  if ("IntersectionObserver" in window) {
    var revealObserver = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            revealObserver.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12, rootMargin: "0px 0px -40px 0px" }
    );
    revealEls.forEach(function (el, i) {
      el.style.transitionDelay = (i % 4) * 0.06 + "s";
      revealObserver.observe(el);
    });
  } else {
    revealEls.forEach(function (el) {
      el.classList.add("is-visible");
    });
  }

  /* ---------- 数字滚动 ---------- */
  function animateCount(el) {
    var target = parseInt(el.getAttribute("data-count"), 10) || 0;
    var duration = 1400;
    var start = null;
    function step(ts) {
      if (!start) start = ts;
      var p = Math.min((ts - start) / duration, 1);
      var eased = 1 - Math.pow(1 - p, 3);
      el.textContent = Math.round(target * eased);
      if (p < 1) requestAnimationFrame(step);
      else el.textContent = target;
    }
    requestAnimationFrame(step);
  }

  var nums = document.querySelectorAll(".stat__num");
  if ("IntersectionObserver" in window) {
    var numObserver = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            animateCount(entry.target);
            numObserver.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.6 }
    );
    nums.forEach(function (n) {
      numObserver.observe(n);
    });
  } else {
    nums.forEach(function (n) {
      n.textContent = n.getAttribute("data-count");
    });
  }

  /* ---------- 打字机 ---------- */
  var typed = document.getElementById("typed");
  if (typed) {
    var phrases = [
      "变成可以运行的产品。",
      "变成顺手好用的工具。",
      "变成团队离不开的系统。",
    ];
    var reduce =
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (reduce) {
      typed.textContent = phrases[0];
    } else {
      var pIndex = 0;
      var cIndex = 0;
      var deleting = false;

      function tick() {
        var full = phrases[pIndex];
        if (!deleting) {
          cIndex++;
          typed.textContent = full.slice(0, cIndex);
          if (cIndex === full.length) {
            deleting = true;
            return setTimeout(tick, 2000);
          }
          return setTimeout(tick, 90);
        }
        cIndex--;
        typed.textContent = full.slice(0, cIndex);
        if (cIndex === 0) {
          deleting = false;
          pIndex = (pIndex + 1) % phrases.length;
          return setTimeout(tick, 400);
        }
        return setTimeout(tick, 45);
      }

      typed.textContent = "";
      setTimeout(tick, 900);
    }
  }

  /* ---------- 作品集渲染（COSMO Code 数据） ---------- */
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  var EYE_SVG =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>';
  var HEART_SVG =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 0 0 0-7.8Z"/></svg>';

  function renderPortfolio(data) {
    var tabsEl = document.getElementById("filterTabs");
    var gridEl = document.getElementById("projectsGrid");
    var countEl = document.getElementById("projectsCount");
    var emptyEl = document.getElementById("projectsEmpty");
    var searchEl = document.getElementById("projectSearch");
    if (!tabsEl || !gridEl) return;

    var projects = data.projects || [];
    var currentCat = "all";
    var cats = [{ code: "all", name: "全部", count: projects.length }].concat(
      (data.categories || []).map(function (c) {
        return { code: c.code, name: c.name, count: c.count };
      })
    );

    tabsEl.innerHTML = cats
      .map(function (c, i) {
        return (
          '<button class="filter-tab' +
          (i === 0 ? " is-active" : "") +
          '" data-cat="' +
          esc(c.code) +
          '" role="tab">' +
          esc(c.name) +
          '<span class="filter-tab__count">' +
          c.count +
          "</span></button>"
        );
      })
      .join("");

    function card(p) {
      var subs = (p.subs || [])
        .slice(0, 3)
        .map(function (s) {
          return "<span>" + esc(s) + "</span>";
        })
        .join("");
      var stats =
        '<span class="work-card__stat">' + EYE_SVG + p.views + "</span>";
      if (p.likes) {
        stats +=
          '<span class="work-card__stat">' + HEART_SVG + p.likes + "</span>";
      }
      var urlLink = p.url
        ? '<a class="work-card__link work-card__link--primary" href="' +
          esc(p.url) +
          '" target="_blank" rel="noreferrer">体验</a>'
        : "";
      return (
        '<article class="work-card" data-cat="' +
        esc(p.cat) +
        '">' +
        '<a class="work-card__media" href="' +
        esc(p.detail) +
        '" target="_blank" rel="noreferrer" aria-label="' +
        esc(p.name) +
        '">' +
        '<img src="' +
        esc(p.img) +
        '" alt="' +
        esc(p.name) +
        '" loading="lazy" onerror="this.style.display=&#39;none&#39;">' +
        '<span class="work-card__cat">' +
        esc(p.catName) +
        "</span></a>" +
        '<div class="work-card__body">' +
        '<h3 class="work-card__title">' +
        esc(p.name) +
        "</h3>" +
        '<p class="work-card__desc">' +
        esc(p.desc || "COSMO Code 平台发布的工业应用。") +
        "</p>" +
        '<div class="work-card__subs">' +
        subs +
        "</div>" +
        '<div class="work-card__foot">' +
        '<div class="work-card__stats">' +
        stats +
        "</div>" +
        '<div class="work-card__links">' +
        urlLink +
        '<a class="work-card__link" href="' +
        esc(p.detail) +
        '" target="_blank" rel="noreferrer">详情 →</a>' +
        "</div></div></div></article>"
      );
    }

    function getQuery() {
      return searchEl ? searchEl.value.trim().toLowerCase() : "";
    }

    function matchesQuery(p, q) {
      if (!q) return true;
      var haystack = [p.name, p.desc, p.catName, (p.subs || []).join(" ")]
        .join(" ")
        .toLowerCase();
      return haystack.indexOf(q) !== -1;
    }

    function render() {
      var q = getQuery();
      var list = projects.filter(function (p) {
        return (
          (currentCat === "all" || p.cat === currentCat) &&
          matchesQuery(p, q)
        );
      });
      gridEl.innerHTML = list.map(card).join("");
      if (countEl) countEl.textContent = "共 " + list.length + " 个应用";
      if (emptyEl) {
        emptyEl.hidden = list.length > 0;
        emptyEl.textContent = q
          ? "未找到与“" + searchEl.value.trim() + "”匹配的作品"
          : "该分类下暂无作品";
      }
      Array.prototype.forEach.call(gridEl.children, function (el, i) {
        el.style.animationDelay = (i % 9) * 0.04 + "s";
        el.classList.add("is-entering");
      });
    }

    render();

    tabsEl.addEventListener("click", function (e) {
      var btn = e.target.closest(".filter-tab");
      if (!btn) return;
      Array.prototype.forEach.call(
        tabsEl.querySelectorAll(".filter-tab"),
        function (t) {
          t.classList.toggle("is-active", t === btn);
        }
      );
      currentCat = btn.getAttribute("data-cat");
      render();
    });

    if (searchEl) searchEl.addEventListener("input", render);
  }

  if (window.PORTFOLIO_DATA && window.PORTFOLIO_DATA.projects) {
    renderPortfolio(window.PORTFOLIO_DATA);
  }
})();
