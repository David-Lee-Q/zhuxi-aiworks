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
  var typedLines = [
    {
      el: document.getElementById("typedLine0"),
      segments: [
        { text: "我是 " },
        { text: "竹溪", strong: true },
        { text: "，一名专注 " },
        { text: "AI Coding", strong: true },
        { text: "的工程师。" }
      ]
    },
    {
      el: document.getElementById("typedLine1"),
      segments: [{ text: "喜欢把模糊的灵感，变成可以运行的产品。" }]
    }
  ];

  function totalTypedChars(line) {
    var total = 0;
    line.segments.forEach(function (segment) {
      total += segment.text.length;
    });
    return total;
  }

  function renderTypedLine(line, count) {
    if (!line.el) return;
    var remaining = count;
    var html = "";
    line.segments.forEach(function (segment) {
      if (remaining <= 0) return;
      var slice = segment.text.slice(0, remaining);
      remaining -= segment.text.length;
      if (!slice) return;
      var safe = esc(slice);
      html += segment.strong ? "<strong>" + safe + "</strong>" : safe;
    });
    line.el.innerHTML = html;
  }

  var terminalBody = document.getElementById("terminalBody");
  var terminalLines = terminalBody
    ? Array.prototype.slice.call(
        terminalBody.querySelectorAll(".terminal__line, .terminal__out")
      )
    : [];
  var terminalTimers = [];
  var heroCaret = document.querySelector(".hero__sub-caret");

  function clearTerminalTimers() {
    terminalTimers.forEach(clearTimeout);
    terminalTimers = [];
  }

  function resetTerminal() {
    if (!terminalBody) return;
    terminalBody.classList.add("terminal__body--js");
    terminalLines.forEach(function (line) {
      line.classList.remove("is-visible");
    });
  }

  function resetLaser() {
    if (heroCaret) heroCaret.classList.remove("is-laser");
  }

  function playLaser() {
    if (!heroCaret) return;
    resetLaser();
    void heroCaret.offsetWidth;
    heroCaret.classList.add("is-laser");
  }

  function playTerminal(duration) {
    if (!terminalBody || !terminalLines.length) return;
    clearTerminalTimers();
    resetTerminal();
    if (reduceMotion) {
      terminalLines.forEach(function (line) {
        line.classList.add("is-visible");
      });
      return;
    }
    var count = terminalLines.length;
    var startDelay = 120;
    var tailDelay = 420;
    var step =
      count > 1
        ? Math.min(420, Math.max(160, (duration - startDelay - tailDelay) / count))
        : 0;
    terminalLines.forEach(function (line, index) {
      terminalTimers.push(
        setTimeout(function () {
          line.classList.add("is-visible");
        }, startDelay + index * step)
      );
    });
  }

  function startHeroTypewriter() {
    var lineIndex = 0;
    var charIndex = 0;

    function clearTypedLines() {
      typedLines.forEach(function (line) {
        if (line.el) line.el.innerHTML = "";
      });
    }

    function tick() {
      if (lineIndex >= typedLines.length) {
        playLaser();
        terminalTimers.push(setTimeout(function () {
          playTerminal(4300);
        }, 480));
        setTimeout(function () {
          lineIndex = 0;
          charIndex = 0;
          clearTypedLines();
          clearTerminalTimers();
          resetTerminal();
          resetLaser();
          setTimeout(tick, 500);
        }, 5000);
        return;
      }
      var line = typedLines[lineIndex];
      var total = totalTypedChars(line);
      if (charIndex <= total) {
        charIndex += 1;
        renderTypedLine(line, charIndex);
        return setTimeout(tick, 38);
      }
      lineIndex += 1;
      charIndex = 0;
      if (lineIndex < typedLines.length) return setTimeout(tick, 180);
      return setTimeout(tick, 120);
    }

    setTimeout(tick, 500);
  }

  var reduceMotion =
    window.matchMedia &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  if (reduceMotion) {
    typedLines.forEach(function (line) {
      renderTypedLine(line, totalTypedChars(line));
    });
  } else {
    typedLines.forEach(function (line) {
      if (line.el) line.el.innerHTML = "";
    });
    resetTerminal();
    resetLaser();
    startHeroTypewriter();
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
  var PIN_SVG =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 3h6l-.8 6.2L17 12v2H7v-2l2.8-2.8L9 3Z"/><path d="M12 14v6"/></svg>';

  function renderPortfolio(data) {
    var tabsEl = document.getElementById("filterTabs");
    var gridEl = document.getElementById("projectsGrid");
    var countEl = document.getElementById("projectsCount");
    var emptyEl = document.getElementById("projectsEmpty");
    var searchEl = document.getElementById("projectSearch");
    if (!tabsEl || !gridEl) return;

    var allProjects = data.projects || [];
    var pinStorageKey = "zhuxi-aiworks-pinned-projects-v1";
    var pinEntries = Array.isArray(window.PORTFOLIO_PINS)
      ? window.PORTFOLIO_PINS
      : [];

    function projectKey(project) {
      return String(project.id || project.name || "").trim();
    }

    function sanitizePinnedKeys(values) {
      var validKeys = {};
      allProjects.forEach(function (p) {
        var key = projectKey(p);
        if (key) validKeys[key] = true;
      });
      var result = [];
      (Array.isArray(values) ? values : []).forEach(function (value) {
        var key = String(value || "").trim();
        if (validKeys[key] && result.indexOf(key) === -1) {
          result.push(key);
        }
      });
      return result;
    }

    function loadLocalPinnedKeys() {
      var stored = null;
      try {
        stored = JSON.parse(
          window.localStorage.getItem(pinStorageKey) || "null"
        );
      } catch (err) {
        stored = null;
      }
      return sanitizePinnedKeys(stored);
    }

    function loadDefaultPinnedKeys() {
      var defaults = [];
      pinEntries.forEach(function (entry) {
        var value = String(entry || "").trim();
        if (!value) return;
        allProjects.forEach(function (p) {
          var key = projectKey(p);
          var name = String(p.name || "").trim();
          var matched = key === value || name === value;
          if (matched && defaults.indexOf(key) === -1) {
            defaults.push(key);
          }
        });
      });
      return defaults;
    }

    var localPinnedKeys = loadLocalPinnedKeys();
    var pinnedKeys =
      localPinnedKeys.length > 0 ? localPinnedKeys : loadDefaultPinnedKeys();

    function cachePinnedKeys() {
      try {
        window.localStorage.setItem(pinStorageKey, JSON.stringify(pinnedKeys));
      } catch (err) {}
    }

    function applyPinnedKeys(values) {
      var next = sanitizePinnedKeys(values);
      var changed =
        next.length !== pinnedKeys.length ||
        next.some(function (key, index) {
          return pinnedKeys[index] !== key;
        });
      pinnedKeys = next;
      if (changed) render();
      return changed;
    }

    function fetchPins() {
      return fetch("/api/pins", {
        method: "GET",
        headers: { Accept: "application/json" },
      })
        .then(function (response) {
          if (!response.ok) throw new Error("pin fetch failed");
          return response.json();
        })
        .then(function (payload) {
          if (!payload) return;
          if (Array.isArray(payload.pinnedKeys)) {
            cachePinnedKeys();
            applyPinnedKeys(payload.pinnedKeys);
          } else {
            persistPinnedKeys();
          }
        })
        .catch(function () {
          cachePinnedKeys();
        });
    }

    function persistPinnedKeys() {
      cachePinnedKeys();
      return fetch("/api/pins", {
        method: "PUT",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ pinnedKeys: pinnedKeys }),
      })
        .then(function (response) {
          if (!response.ok) throw new Error("pin save failed");
          return response.json();
        })
        .catch(function () {});
    }

    function getPinRank(project) {
      var index = pinnedKeys.indexOf(projectKey(project));
      return index === -1 ? null : index;
    }

    function isPinned(project) {
      return getPinRank(project) !== null;
    }

    function togglePin(project) {
      var key = projectKey(project);
      var index = pinnedKeys.indexOf(key);
      if (index === -1) {
        pinnedKeys.unshift(key);
      } else {
        pinnedKeys.splice(index, 1);
      }
      render();
      persistPinnedKeys();
    }

    function parseProjectDate(project) {
      var value = Date.parse(String(project.date || "").replace(/-/g, "/"));
      return isNaN(value) ? 0 : value;
    }

    function compareProjects(a, b) {
      var rankA = getPinRank(a);
      var rankB = getPinRank(b);
      if (rankA !== null || rankB !== null) {
        if (rankA !== null && rankB !== null) return rankA - rankB;
        return rankA === null ? 1 : -1;
      }
      var dateA = parseProjectDate(a);
      var dateB = parseProjectDate(b);
      if (dateA !== dateB) return dateB - dateA;
      var viewDiff = (b.views || 0) - (a.views || 0);
      if (viewDiff !== 0) return viewDiff;
      return String(a.id || "").localeCompare(String(b.id || ""));
    }

    var currentCat = "all";
    var cats = [{ code: "all", name: "全部", count: allProjects.length }].concat(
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
      var pinned = isPinned(p);
      var pinButton =
        '<button class="work-card__pin-btn' +
        (pinned ? " is-pinned" : "") +
        '" type="button" data-pin-key="' +
        esc(projectKey(p)) +
        '" aria-label="' +
        (pinned ? "取消置顶" : "置顶") +
        '" aria-pressed="' +
        (pinned ? "true" : "false") +
        '">' +
        PIN_SVG +
        "<span>" +
        (pinned ? "已置顶" : "置顶") +
        "</span></button>";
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
         "</span>" +
         "</a>" +
         pinButton +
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
      var list = allProjects
        .slice()
        .sort(compareProjects)
        .filter(function (p) {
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
    fetchPins();
    window.addEventListener("focus", fetchPins);
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "visible") fetchPins();
    });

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

    gridEl.addEventListener("click", function (e) {
      var btn = e.target.closest(".work-card__pin-btn");
      if (!btn) return;
      e.preventDefault();
      var key = btn.getAttribute("data-pin-key");
      for (var i = 0; i < allProjects.length; i += 1) {
        if (projectKey(allProjects[i]) === key) {
          togglePin(allProjects[i]);
          break;
        }
      }
    });
  }

  if (window.PORTFOLIO_DATA && window.PORTFOLIO_DATA.projects) {
    renderPortfolio(window.PORTFOLIO_DATA);
  }
})();
