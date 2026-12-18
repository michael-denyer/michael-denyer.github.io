// Per-character mechanical Solari / flip-clock repository board with expanded hover preview card.

const CELL_COUNT = 19;
const DRUM = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-. ";

const LANG_COLORS = {
  Python: "#4b8bbe",
  Rust: "#dea584",
  TypeScript: "#3178c6",
  JavaScript: "#f1e05a",
  R: "#276dc3",
  Shell: "#89e051",
  Go: "#00add8",
  "C++": "#f34b7d",
  C: "#7c8ea8",
  HTML: "#e34c26",
  CSS: "#663399",
};

function relativeTime(iso) {
  if (!iso) return "Public repo";
  const ms = Date.now() - Date.parse(iso);
  if (!Number.isFinite(ms) || ms < 0) return "Recently updated";
  const mins = Math.floor(ms / 60000);
  if (mins < 60) return `Updated ${Math.max(1, mins)}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `Updated ${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `Updated ${days}d ago`;
  const months = Math.floor(days / 30);
  return `Updated ${months}mo ago`;
}

// Center-pad uppercase repo label across the 19 individual split-flap letter tiles
function formatSlots(name) {
  const raw = String(name ?? "").toUpperCase().replace(/[^A-Z0-9._-]/g, " ");
  const clipped = raw.length > CELL_COUNT ? `${raw.slice(0, CELL_COUNT - 1)}…` : raw;
  const padLeft = Math.floor((CELL_COUNT - clipped.length) / 2);
  return clipped.padStart(padLeft + clipped.length, " ").padEnd(CELL_COUNT, " ");
}

function buildCell() {
  const el = document.createElement("span");
  el.className = "flap-cell";
  el.setAttribute("aria-hidden", "true");

  const makeHalf = (cls) => {
    const h = document.createElement("span");
    h.className = `cell-half ${cls}`;
    const glyph = document.createElement("span");
    glyph.textContent = " ";
    h.appendChild(glyph);
    return { h, glyph };
  };

  const sTop = makeHalf("cell-static-top");
  const sBot = makeHalf("cell-static-bottom");
  const aTop = makeHalf("cell-anim-top");
  const aBot = makeHalf("cell-anim-bottom");
  const seam = document.createElement("span");
  seam.className = "cell-seam";

  el.append(sTop.h, sBot.h, aTop.h, aBot.h, seam);

  return {
    el,
    sTop: sTop.glyph,
    sBot: sBot.glyph,
    aTopEl: aTop.h,
    aTop: aTop.glyph,
    aBotEl: aBot.h,
    aBot: aBot.glyph,
    char: " ",
    timers: [],
  };
}

function clearCellTimers(cell) {
  for (const id of cell.timers) clearTimeout(id);
  cell.timers.length = 0;
}

function setCellImmediate(cell, ch) {
  clearCellTimers(cell);
  cell.char = ch;
  cell.sTop.textContent = ch;
  cell.sBot.textContent = ch;
  cell.aTop.textContent = ch;
  cell.aBot.textContent = ch;
  cell.aTopEl.classList.remove("flip-fast", "flip-final");
  cell.aBotEl.classList.remove("flip-fast", "flip-final");
}

function triggerSingleLeaf(cell, fromChar, toChar, fast) {
  const cls = fast ? "flip-fast" : "flip-final";
  const dur = fast ? 145 : 300;
  cell.char = toChar;
  cell.sTop.textContent = toChar;
  cell.sBot.textContent = fromChar;
  cell.aTop.textContent = fromChar;
  cell.aBot.textContent = toChar;

  cell.aTopEl.classList.remove("flip-fast", "flip-final");
  cell.aBotEl.classList.remove("flip-fast", "flip-final");
  void cell.aTopEl.offsetWidth;
  cell.aTopEl.classList.add(cls);
  cell.aBotEl.classList.add(cls);

  const doneId = window.setTimeout(() => {
    cell.sBot.textContent = toChar;
    cell.aTop.textContent = toChar;
    cell.aTopEl.classList.remove("flip-fast", "flip-final");
    cell.aBotEl.classList.remove("flip-fast", "flip-final");
  }, dur);
  cell.timers.push(doneId);
}

// Build a short realistic Solari drum sequence from `fromChar` to `toChar`
function drumSteps(fromChar, toChar, colIndex) {
  if (fromChar === toChar) return [];
  const startIdx = Math.max(0, DRUM.indexOf(fromChar));
  const mid1 = DRUM[(startIdx + 7 + colIndex * 3) % DRUM.length];
  const mid2 = DRUM[(startIdx + 15 + colIndex * 5) % DRUM.length];
  const steps = [];
  if (mid1 !== fromChar && mid1 !== toChar) steps.push(mid1);
  if (mid2 !== mid1 && mid2 !== toChar) steps.push(mid2);
  steps.push(toChar);
  return steps;
}

export function createSplitFlap(container, { onManualFlip } = {}) {
  const link = container.querySelector("#repo-flap");
  const prevBtn = container.querySelector("#repo-prev");
  const nextBtn = container.querySelector("#repo-next");
  const preview = container.querySelector("#repo-preview");

  const pvTitle = preview.querySelector(".pv-title");
  const pvLang = preview.querySelector(".pv-lang");
  const pvLangDot = preview.querySelector(".pv-lang-dot");
  const pvLangName = preview.querySelector(".pv-lang-name");
  const pvDesc = preview.querySelector(".pv-desc");
  const pvTopics = preview.querySelector(".pv-topics");
  const pvStats = preview.querySelector(".pv-stats");
  const pvIndex = preview.querySelector(".pv-index");

  // Populate the 19 individual split-flap character cells
  link.replaceChildren();
  const cells = Array.from({ length: CELL_COUNT }, () => {
    const cell = buildCell();
    link.appendChild(cell.el);
    return cell;
  });

  let repos = [];
  let index = 0;
  let hovered = false;
  let paused = false;
  let flipping = false;
  let flipDoneTimer = 0;
  let firstFlipTimer = 0;
  let autoTimer = 0;

  function renderPreview(repo) {
    if (!repo) return;
    link.href = repo.url;
    link.setAttribute("aria-label", `Open ${repo.name} on GitHub`);
    preview.href = repo.url;
    pvTitle.textContent = repo.name;
    pvDesc.textContent = repo.description || "Public open-source repository on GitHub.";

    if (repo.language) {
      pvLang.hidden = false;
      pvLangDot.style.background = LANG_COLORS[repo.language] ?? "#2cf2ff";
      pvLangName.textContent = repo.language;
    } else {
      pvLang.hidden = true;
    }

    pvTopics.replaceChildren();
    const topics = repo.topics ?? [];
    pvTopics.hidden = topics.length === 0;
    for (const topic of topics) {
      const chip = document.createElement("span");
      chip.className = "pv-topic";
      chip.textContent = topic;
      pvTopics.appendChild(chip);
    }

    const parts = [];
    if (Number.isFinite(repo.stars)) parts.push(`★ ${repo.stars}`);
    if (Number.isFinite(repo.forks) && repo.forks > 0) parts.push(`⑂ ${repo.forks}`);
    parts.push(relativeTime(repo.pushedAt));
    pvStats.textContent = parts.join("  ·  ");
    pvIndex.textContent = `${index + 1} / ${repos.length}`;
  }

  function setImmediate(repo) {
    if (!repo) return;
    clearTimeout(flipDoneTimer);
    flipping = false;
    const slots = formatSlots(repo.name);
    for (let i = 0; i < CELL_COUNT; i++) {
      setCellImmediate(cells[i], slots[i]);
    }
    renderPreview(repo);
  }

  function flipTo(nextIndex, manual = false) {
    if (repos.length < 2) return;
    const prevRepo = repos[index];
    index = ((nextIndex % repos.length) + repos.length) % repos.length;
    const nextRepo = repos[index];
    if (!prevRepo || !nextRepo || prevRepo.name === nextRepo.name) {
      setImmediate(nextRepo);
      return;
    }

    if (manual) onManualFlip?.();
    renderPreview(nextRepo);

    if (paused && !manual) {
      setImmediate(nextRepo);
      return;
    }

    clearTimeout(flipDoneTimer);
    flipping = true;

    const targetSlots = formatSlots(nextRepo.name);
    let maxEndMs = 0;

    for (let i = 0; i < CELL_COUNT; i++) {
      const cell = cells[i];
      clearCellTimers(cell);
      const fromChar = cell.char;
      const toChar = targetSlots[i];
      const seq = drumSteps(fromChar, toChar, i);
      if (!seq.length) continue;

      const colDelay = i * 32; // crisp left-to-right Solari cascade wave
      let cursor = fromChar;
      let t = colDelay;

      seq.forEach((nextChar, stepIdx) => {
        const isLast = stepIdx === seq.length - 1;
        const prevCh = cursor;
        const fireAt = t;
        const id = window.setTimeout(() => {
          triggerSingleLeaf(cell, prevCh, nextChar, !isLast);
        }, fireAt);
        cell.timers.push(id);
        cursor = nextChar;
        t += isLast ? 305 : 135;
      });

      if (t > maxEndMs) maxEndMs = t;
    }

    flipDoneTimer = window.setTimeout(() => {
      flipping = false;
    }, maxEndMs + 40);
  }

  function schedule() {
    clearTimeout(firstFlipTimer);
    clearInterval(autoTimer);
    // Fire an unmistakable per-character Solari cascade shortly after load, then cycle smoothly
    firstFlipTimer = window.setTimeout(() => {
      if (!paused && !hovered && !document.hidden && !flipping && repos.length >= 2) {
        flipTo(index + 1, false);
      }
      autoTimer = window.setInterval(() => {
        if (paused || hovered || document.hidden || flipping || repos.length < 2) return;
        flipTo(index + 1, false);
      }, 4500);
    }, 2000);
  }

  const onEnter = () => {
    hovered = true;
    container.classList.add("is-open");
  };
  const onLeave = () => {
    hovered = false;
    container.classList.remove("is-open");
  };

  container.addEventListener("mouseenter", onEnter);
  container.addEventListener("mouseleave", onLeave);
  container.addEventListener("focusin", onEnter);
  container.addEventListener("focusout", (e) => {
    if (!container.contains(e.relatedTarget)) onLeave();
  });

  prevBtn.addEventListener("click", (e) => {
    e.preventDefault();
    flipTo(index - 1, true);
  });
  nextBtn.addEventListener("click", (e) => {
    e.preventDefault();
    flipTo(index + 1, true);
  });

  return {
    setRepos(list) {
      if (!Array.isArray(list) || !list.length) return;
      const currentName = repos[index]?.name;
      repos = list;
      const keepIdx = currentName ? repos.findIndex((r) => r.name === currentName) : -1;
      index = keepIdx >= 0 ? keepIdx : 0;
      setImmediate(repos[index]);
      schedule();
    },
    setPaused(isPaused) {
      paused = Boolean(isPaused);
    },
    stepNext() {
      flipTo(index + 1, false);
    },
  };
}
