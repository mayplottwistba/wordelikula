
/* =========================================================
   WORDelikula — COMPLETE JAVASCRIPT
   Files: films.json and puzzles.json
========================================================= */

const FILMS_URL = "data/films.json";
const PUZZLES_URL = "data/puzzles.json";
const MAX_GUESSES = 8;

// Change this only if you want to reset saved game progress.
const STORAGE_KEY = "wordelikula_progress_v1";

let films = [];
let puzzles = [];
let answer = null;
let currentPuzzle = null;
let guesses = [];
let gameOver = false;
let viewingPreviousPuzzle = false;

/* =========================================================
   DOM ELEMENTS
========================================================= */

const searchInput = document.getElementById("film-search");
const suggestionsBox = document.getElementById("suggestions");
const resultsBody = document.getElementById("results-body");
const guessCount = document.getElementById("guess-count");
const message = document.getElementById("message");
const puzzleDate = document.getElementById("puzzle-date");

const winSection = document.getElementById("win-section");
const answerTitle = document.getElementById("answer-title");
const winDescription = document.getElementById("win-description");
const shareBtn = document.getElementById("shareBtn");

const previousPuzzlesBtn =
  document.getElementById("previousPuzzlesBtn");

const drawerOverlay = document.getElementById("drawerOverlay");
const previousDrawer =
  document.getElementById("previousPuzzlesDrawer");

const closeDrawerBtn = document.getElementById("closeDrawerBtn");
const previousPuzzleList =
  document.getElementById("previousPuzzleList");

const totalPuzzles = document.getElementById("totalPuzzles");
const solvedPuzzles = document.getElementById("solvedPuzzles");

/* =========================================================
   HELPERS
========================================================= */

function getToday() {
  const now = new Date();

  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

function getNames(value) {
  if (!value) return [];

  if (!Array.isArray(value)) {
    value = [value];
  }

  return value
    .map(item => {
      if (typeof item === "string") return item.trim();

      if (item && typeof item === "object") {
        return String(item.name || "").trim();
      }

      return "";
    })
    .filter(Boolean);
}

function uniqueNames(values) {
  const seen = new Set();

  return values.filter(value => {
    const key = value.toLowerCase();

    if (seen.has(key)) return false;

    seen.add(key);
    return true;
  });
}

function getYear(film) {
  if (film.year) return Number(film.year);

  if (film.releaseDate) {
    return Number(String(film.releaseDate).slice(0, 4));
  }

  return null;
}

function getRuntime(film) {
  return Number(film.runtimeMinutes || film.runtime || 0);
}

function getFilmTitle(film) {
  return (
    film.philippineTitle ||
    film.title ||
    film.originalTitle ||
    "Untitled Film"
  );
}

function getFilmId(film) {
  return String(film.id);
}

function formatDate(dateString) {
  if (!dateString) return "";

  const date = new Date(`${dateString}T00:00:00`);

  return date.toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric"
  });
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

function getStorage() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) || {};
  } catch {
    return {};
  }
}

function saveProgress() {
  const storage = getStorage();

  storage[currentPuzzle.date] = {
    guesses: guesses.map(film => getFilmId(film)),
    gameOver,
    won: gameOver && guesses.length > 0 &&
      guesses.some(film => getFilmId(film) === getFilmId(answer))
  };

  localStorage.setItem(STORAGE_KEY, JSON.stringify(storage));
}

/* =========================================================
   LOAD JSON FILES
========================================================= */

async function initializeGame() {
  try {
    setMessage("Loading puzzles...", "loading");

    const [filmsResponse, puzzlesResponse] = await Promise.all([
      fetch(FILMS_URL),
      fetch(PUZZLES_URL)
    ]);

    if (!filmsResponse.ok) {
      throw new Error("Could not load films.json");
    }

    if (!puzzlesResponse.ok) {
      throw new Error("Could not load puzzles.json");
    }

    const filmsData = await filmsResponse.json();
    const puzzlesData = await puzzlesResponse.json();

    films = Array.isArray(filmsData)
      ? filmsData
      : filmsData.films || [];

    puzzles = Array.isArray(puzzlesData)
      ? puzzlesData
      : puzzlesData.puzzles || [];

    if (!films.length) {
      throw new Error("No films found in films.json");
    }

    if (!puzzles.length) {
      throw new Error("No puzzles found in puzzles.json");
    }

    loadPuzzle(getToday());

    renderPreviousPuzzles();

  } catch (error) {
    console.error(error);

    setMessage(
      "Error loading game. Check your JSON files. " + error.message,
      "error"
    );

    if (puzzleDate) {
      puzzleDate.textContent = "UNABLE TO LOAD PUZZLE";
    }
  }
}

/* =========================================================
   LOAD A PUZZLE
========================================================= */

function loadPuzzle(date, readOnly = false) {
  const selectedPuzzle = puzzles.find(p => p.date === date);

  if (!selectedPuzzle) {
    setMessage("No puzzle found for this date.", "error");
    return;
  }

  const selectedAnswer = films.find(
    film => getFilmId(film) === String(selectedPuzzle.filmId)
  );

  if (!selectedAnswer) {
    console.error("Mystery film not found:", selectedPuzzle.filmId);

    setMessage(
      `Mystery film not found in films.json. ID: ${selectedPuzzle.filmId}`,
      "error"
    );

    return;
  }

  currentPuzzle = selectedPuzzle;
  answer = selectedAnswer;
  viewingPreviousPuzzle = readOnly;

  guesses = [];
  gameOver = false;

  const storage = getStorage();
  const saved = storage[date];

  if (saved && Array.isArray(saved.guesses)) {
    guesses = saved.guesses
      .map(id => films.find(film => getFilmId(film) === String(id)))
      .filter(Boolean);

    gameOver = Boolean(saved.gameOver);
  }

  if (guesses.length >= MAX_GUESSES) {
    gameOver = true;
  }

  if (guesses.some(film => getFilmId(film) === getFilmId(answer))) {
    gameOver = true;
  }

  puzzleDate.textContent =
    `PUZZLE #${selectedPuzzle.puzzle_number || ""} · ${date}`;

  searchInput.value = "";
  searchInput.disabled = gameOver || readOnly;
  suggestionsBox.innerHTML = "";

  winSection.classList.add("hidden");

  renderResults();
  updateGuessCount();

  if (gameOver) {
    showGameResult();
  } else if (readOnly) {
    setMessage("Viewing a previous puzzle.", "info");
  } else {
    setMessage("", "");
  }
}

/* =========================================================
   SEARCH AND AUTOCOMPLETE
========================================================= */

searchInput.addEventListener("input", () => {
  const query = searchInput.value.trim().toLowerCase();

  suggestionsBox.innerHTML = "";

  if (!query || gameOver || viewingPreviousPuzzle) return;

  const alreadyGuessed = new Set(
    guesses.map(film => getFilmId(film))
  );

  const matches = films
    .filter(film => {
      const title = getFilmTitle(film).toLowerCase();
      const original = String(film.originalTitle || "").toLowerCase();

      return (
        title.includes(query) ||
        original.includes(query)
      );
    })
    .filter(film => !alreadyGuessed.has(getFilmId(film)))
    .slice(0, 10);

  if (!matches.length) {
    suggestionsBox.innerHTML =
      `<div class="suggestion-empty">No films found.</div>`;
    return;
  }

  matches.forEach(film => {
    const item = document.createElement("button");

    item.type = "button";
    item.className = "suggestion-item";

    const year = getYear(film) || "";

    item.innerHTML = `
      <span>${escapeHTML(getFilmTitle(film))}</span>
      <small>${escapeHTML(year)}</small>
    `;

    item.addEventListener("click", () => submitGuess(film));

    suggestionsBox.appendChild(item);
  });
});

document.addEventListener("click", event => {
  if (
    !event.target.closest(".search-wrapper") &&
    suggestionsBox
  ) {
    suggestionsBox.innerHTML = "";
  }
});

searchInput.addEventListener("keydown", event => {
  if (event.key === "Escape") {
    suggestionsBox.innerHTML = "";
  }
});

/* =========================================================
   SUBMIT GUESS
========================================================= */

function submitGuess(film) {
  if (gameOver || viewingPreviousPuzzle || !film) return;

  const id = getFilmId(film);

  if (guesses.some(item => getFilmId(item) === id)) {
    setMessage("You already guessed that film.", "error");
    return;
  }

  guesses.push(film);

  searchInput.value = "";
  suggestionsBox.innerHTML = "";

  renderResults();
  updateGuessCount();

  const correct = id === getFilmId(answer);

  if (correct) {
    gameOver = true;
    setMessage("", "");
    saveProgress();
    showGameResult();
    return;
  }

  if (guesses.length >= MAX_GUESSES) {
    gameOver = true;
    saveProgress();
    showGameResult();
    return;
  }

  setMessage("Not quite! Try another film.", "info");
  saveProgress();
}

/* =========================================================
   ATTRIBUTE COMPARISON
========================================================= */

function getCommonValues(guessValues, answerValues) {
  const answerSet = new Set(
    answerValues.map(value => value.toLowerCase())
  );

  return guessValues.filter(value =>
    answerSet.has(value.toLowerCase())
  );
}

function compareListAttribute(guess, target, field) {
  const guessValues = uniqueNames(getNames(guess[field]));
  const targetValues = uniqueNames(getNames(target[field]));

  const common = getCommonValues(guessValues, targetValues);

  if (common.length > 0) {
    return {
      text: common.join(", "),
      status: "exact",
      label: "COMMON VALUE"
    };
  }

  // No common value: show the ACTUAL value of the guessed film.
  return {
    text: guessValues.length ? guessValues.join(", ") : "NONE",
    status: "no-match",
    label: "NO COMMON VALUE"
  };
}

/* =========================================================
   COMMON ACTOR DISPLAY
========================================================= */

function compareActors(guess, target) {
  const guessCast = uniqueNames(getNames(guess.cast));
  const targetCast = uniqueNames(getNames(target.cast));

  const common = getCommonValues(guessCast, targetCast);

  if (common.length === 0) {
    return {
      text: "NONE",
      status: "no-match",
      label: "NO COMMON VALUE"
    };
  }

  if (common.length >= 3) {
    return {
      text: "EVERYONE",
      status: "exact",
      label: "COMMON VALUE"
    };
  }

  return {
    text: common.join(", "),
    status: "exact",
    label: "COMMON VALUE"
  };
}

/* =========================================================
   YEAR COMPARISON
========================================================= */

function compareYear(guess, target) {
  const guessYear = getYear(guess);
  const targetYear = getYear(target);

  if (!guessYear || !targetYear) {
    return {
      text: guessYear || "NONE",
      status: "no-match",
      label: "NO MATCH"
    };
  }

  const difference = guessYear - targetYear;

  if (difference === 0) {
    return {
      text: guessYear,
      status: "exact",
      label: "EXACT MATCH"
    };
  }

  let status = "no-match";

  if (Math.abs(difference) <= 3) {
    status = "near";
  }

  return {
    text: `${guessYear}<br>${difference > 0 ? "↓" : "↑"}`,
    status,
    label: ""
  };
}

/* =========================================================
   RUNTIME COMPARISON
========================================================= */

function compareRuntime(guess, target) {
  const guessRuntime = getRuntime(guess);
  const targetRuntime = getRuntime(target);

  if (!guessRuntime || !targetRuntime) {
    return {
      text: guessRuntime ? `${guessRuntime} min` : "NONE",
      status: "no-match",
      label: "NO MATCH"
    };
  }

  const difference = guessRuntime - targetRuntime;
  const absoluteDifference = Math.abs(difference);

  let status = "no-match";
  let label = "";

  if (difference === 0) {
    status = "exact";
    label = "EXACT MATCH";
  } else if (absoluteDifference <= 10) {
    status = "close";
  } else if (absoluteDifference <= 20) {
    status = "near";
  }

  return {
    text: `${guessRuntime} min<br>${difference > 0 ? "↓" : difference < 0 ? "↑" : ""}`,
    status,
    label
  };
}

/* =========================================================
   BUILD RESULT ROW
========================================================= */

function createCell(text, status, label = "") {
  const td = document.createElement("td");

  td.className = `result-cell ${status}`;

  td.innerHTML = `
    <div class="cell-content">${text}</div>
    ${label ? `<small class="cell-label">${escapeHTML(label)}</small>` : ""}
  `;

  return td;
}

function renderResults() {
  resultsBody.innerHTML = "";

  guesses.forEach(guess => {
    const row = document.createElement("tr");

    // Film title
    row.appendChild(
      createCell(
        escapeHTML(getFilmTitle(guess)),
        "film-cell"
      )
    );

    // Year
    const yearResult = compareYear(guess, answer);
    row.appendChild(
      createCell(yearResult.text, yearResult.status, yearResult.label)
    );

    // Genre
    const genreResult = compareListAttribute(guess, answer, "genres");
    row.appendChild(
      createCell(
        escapeHTML(genreResult.text),
        genreResult.status,
        genreResult.label
      )
    );

    // Director
    const directorResult = compareListAttribute(guess, answer, "director");
    row.appendChild(
      createCell(
        escapeHTML(directorResult.text),
        directorResult.status,
        directorResult.label
      )
    );

    // Writer
    const writerResult = compareListAttribute(guess, answer, "writers");
    row.appendChild(
      createCell(
        escapeHTML(writerResult.text),
        writerResult.status,
        writerResult.label
      )
    );

    // Runtime
    const runtimeResult = compareRuntime(guess, answer);
    row.appendChild(
      createCell(runtimeResult.text, runtimeResult.status, runtimeResult.label)
    );

    // Common actor
    const actorResult = compareActors(guess, answer);
    row.appendChild(
      createCell(
        escapeHTML(actorResult.text),
        actorResult.status,
        actorResult.label
      )
    );

    // Production company
    const productionResult = compareListAttribute(
      guess,
      answer,
      "productionCompanies"
    );

    row.appendChild(
      createCell(
        escapeHTML(productionResult.text),
        productionResult.status,
        productionResult.label
      )
    );

    resultsBody.appendChild(row);
  });

  // Empty rows to preserve the 8-row game grid
  for (let i = guesses.length; i < MAX_GUESSES; i++) {
    const row = document.createElement("tr");
    row.className = "empty-row";

    for (let j = 0; j < 8; j++) {
      const cell = document.createElement("td");
      cell.innerHTML = "&nbsp;";
      row.appendChild(cell);
    }

    resultsBody.appendChild(row);
  }
}

/* =========================================================
   COUNTER AND MESSAGES
========================================================= */

function updateGuessCount() {
  guessCount.textContent = guesses.length;
}

function setMessage(text, type = "") {
  message.textContent = text;
  message.className = `message ${type}`;
}

/* =========================================================
   GAME END / WIN / LOSS
========================================================= */

function showGameResult() {
  searchInput.disabled = true;
  suggestionsBox.innerHTML = "";

  winSection.classList.remove("hidden");

  const won = guesses.some(
    film => getFilmId(film) === getFilmId(answer)
  );

  answerTitle.textContent = getFilmTitle(answer);

  if (won) {
    winSection.classList.remove("lost");
    winDescription.textContent =
      `You identified the mystery film in ${guesses.length} ${guesses.length === 1 ? "guess" : "guesses"}!`;

    const heading = winSection.querySelector("h2");
    if (heading) heading.textContent = "YOU GOT IT!";
  } else {
    winSection.classList.add("lost");
    winDescription.textContent =
      `You used all ${MAX_GUESSES} guesses. Better luck next time!`;

    const heading = winSection.querySelector("h2");
    if (heading) heading.textContent = "GAME OVER";
  }

  saveProgress();
  renderPreviousPuzzles();
}

/* =========================================================
   SHARE RESULT
========================================================= */

if (shareBtn) {
  shareBtn.addEventListener("click", async () => {
    const won = guesses.some(
      film => getFilmId(film) === getFilmId(answer)
    );

    const squares = guesses.map(guess => {
      const correct = getFilmId(guess) === getFilmId(answer);
      return correct ? "🟩" : "⬜";
    }).join("");

    const shareText = [
      "WORDelikula · A Filipino Film Guessing Game",
      `Puzzle #${currentPuzzle.puzzle_number}`,
      won ? "YOU GOT IT!" : "GAME OVER",
      `${guesses.length}/${MAX_GUESSES} guesses`,
      squares,
      "",
      window.location.href
    ].join("\n");

    try {
      if (navigator.share) {
        await navigator.share({
          title: "WORDelikula",
          text: shareText
        });
      } else {
        await navigator.clipboard.writeText(shareText);
        shareBtn.textContent = "COPIED!";

        setTimeout(() => {
          shareBtn.textContent = "SHARE";
        }, 2000);
      }
    } catch (error) {
      if (error.name !== "AbortError") {
        console.error("Sharing failed:", error);
      }
    }
  });
}

/* =========================================================
   PREVIOUS PUZZLES DRAWER
========================================================= */

function openDrawer() {
  drawerOverlay.classList.add("active");
  previousDrawer.classList.add("active");
  document.body.classList.add("drawer-open");
}

function closeDrawer() {
  drawerOverlay.classList.remove("active");
  previousDrawer.classList.remove("active");
  document.body.classList.remove("drawer-open");
}

previousPuzzlesBtn?.addEventListener("click", openDrawer);
closeDrawerBtn?.addEventListener("click", closeDrawer);
drawerOverlay?.addEventListener("click", closeDrawer);

document.addEventListener("keydown", event => {
  if (event.key === "Escape") {
    closeDrawer();
  }
});

/* =========================================================
   PREVIOUS PUZZLES LIST
========================================================= */

function renderPreviousPuzzles() {
  if (!previousPuzzleList) return;

  previousPuzzleList.innerHTML = "";

  const storage = getStorage();

  const sortedPuzzles = [...puzzles].sort((a, b) =>
    b.date.localeCompare(a.date)
  );

  const completedCount = sortedPuzzles.filter(puzzle => {
    return storage[puzzle.date]?.gameOver;
  }).length;

  totalPuzzles.textContent = sortedPuzzles.length;
  solvedPuzzles.textContent = completedCount;

  sortedPuzzles.forEach(puzzle => {
    const saved = storage[puzzle.date];
    const isCurrent = currentPuzzle?.date === puzzle.date;

    const item = document.createElement("button");

    item.type = "button";
    item.className = "previous-puzzle-item";

    if (isCurrent) {
      item.classList.add("selected");
    }

    const statusText = saved?.gameOver
      ? "COMPLETED · VIEW"
      : "PLAY PUZZLE";

    item.innerHTML = `
      <div class="puzzle-info">
        <strong>Puzzle #${escapeHTML(puzzle.puzzle_number)}</strong>
        <span>${escapeHTML(formatDate(puzzle.date))}</span>
      </div>
      <span class="puzzle-status ${saved?.gameOver ? "" : "not-solved"}">
        ${statusText}
      </span>
    `;

    item.addEventListener("click", () => {
      loadPuzzle(puzzle.date, puzzle.date !== getToday());
      closeDrawer();
    });

    previousPuzzleList.appendChild(item);
  });

  if (!sortedPuzzles.length) {
    previousPuzzleList.innerHTML =
      `<p class="archive-empty">No previous puzzles yet.</p>`;
  }
}

/* =========================================================
   START GAME
========================================================= */

initializeGame();
