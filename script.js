
/* =========================================================
   WORDelikula
   Filipino Film Guessing Game
   ========================================================= */

const FILMS_URL = "data/films.json";
const PUZZLES_URL = "data/puzzles.json";
const MAX_GUESSES = 8;

/* =========================================================
   DOM ELEMENTS
   ========================================================= */

const searchInput = document.getElementById("film-search");
const suggestionsBox = document.getElementById("suggestions");
const resultsBody = document.getElementById("results-body");
const messageElement = document.getElementById("message");
const puzzleDateElement = document.getElementById("puzzle-date");

const guessCountElement = document.getElementById("guess-count");

const winSection = document.getElementById("win-section");
const endHeading = document.getElementById("end-heading");
const endDescription = document.getElementById("end-description");
const answerTitle = document.getElementById("answer-title");
const shareButton = document.getElementById("shareBtn");

const previousPuzzlesBtn = document.getElementById("previousPuzzlesBtn");
const drawerOverlay = document.getElementById("drawerOverlay");
const previousDrawer = document.getElementById("previousPuzzlesDrawer");
const closeDrawerBtn = document.getElementById("closeDrawerBtn");

const totalPuzzlesElement = document.getElementById("totalPuzzles");
const solvedPuzzlesElement = document.getElementById("solvedPuzzles");
const previousPuzzleList = document.getElementById("previousPuzzleList");

/* =========================================================
   GAME STATE
   ========================================================= */

let films = [];
let puzzles = [];

let currentPuzzle = null;
let answerFilm = null;

let guesses = [];
let gameFinished = false;
let currentPuzzleDate = null;

let activeSuggestions = [];
let selectedSuggestionIndex = -1;

/* =========================================================
   HELPERS
   ========================================================= */

function normalizeText(value) {
  return String(value ?? "")
    .toLowerCase()
    .trim()
    .replace(/[^\p{L}\p{N}\s]/gu, "")
    .replace(/\s+/g, " ");
}

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => {
    const entities = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;"
    };

    return entities[character];
  });
}

function getLocalDateString(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

function formatPuzzleDate(dateString) {
  if (!dateString) return "";

  const date = new Date(`${dateString}T00:00:00`);

  if (Number.isNaN(date.getTime())) {
    return dateString;
  }

  return date.toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric"
  });
}

function getYear(film) {
  if (film.year !== undefined && film.year !== null && film.year !== "") {
    return Number(film.year);
  }

  if (film.releaseDate) {
    return Number(String(film.releaseDate).slice(0, 4));
  }

  return null;
}

function getRuntime(film) {
  const value = film.runtimeMinutes ?? film.runtime;

  if (value === null || value === undefined || value === "") {
    return null;
  }

  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/*
  Handles arrays such as:
  ["Drama", "Comedy"]

  And arrays of objects such as:
  [{ "name": "Drama" }, { "name": "Comedy" }]

  Also handles a single string or object.
*/

function getNames(value) {
  if (value === null || value === undefined || value === "") {
    return [];
  }

  const items = Array.isArray(value) ? value : [value];

  return items
    .map(item => {
      if (typeof item === "string" || typeof item === "number") {
        return String(item).trim();
      }

      if (typeof item === "object") {
        return String(
          item.name ??
          item.title ??
          item.originalName ??
          ""
        ).trim();
      }

      return "";
    })
    .filter(Boolean);
}

function getGenres(film) {
  return getNames(film.genres ?? film.genre);
}

function getDirectors(film) {
  return getNames(film.directors ?? film.director);
}

function getWriters(film) {
  return getNames(
    film.writers ??
    film.writer ??
    film.screenwriters
  );
}

function getCast(film) {
  return getNames(
    film.cast ??
    film.actors ??
    film.starring
  );
}

function getProductionCompanies(film) {
  return getNames(
    film.productionCompanies ??
    film.productionCompany ??
    film.production_company
  );
}

function getFilmTitle(film) {
  return (
    film.title ||
    film.philippineTitle ||
    film.originalTitle ||
    "Untitled Film"
  );
}

function getAllFilmTitles(film) {
  return [
    film.title,
    film.philippineTitle,
    film.originalTitle
  ].filter(Boolean);
}

function uniqueValues(values) {
  const seen = new Set();

  return values.filter(value => {
    const normalized = normalizeText(value);

    if (!normalized || seen.has(normalized)) {
      return false;
    }

    seen.add(normalized);
    return true;
  });
}

function getCommonValues(guessValues, answerValues) {
  const answerSet = new Set(answerValues.map(normalizeText));

  return uniqueValues(
    guessValues.filter(value => answerSet.has(normalizeText(value)))
  );
}

/* =========================================================
   LOAD DATABASE
   ========================================================= */

async function loadDatabase() {
  try {
    showMessage("Loading puzzles...");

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
      throw new Error("Your films.json file is empty or invalid.");
    }

    if (!puzzles.length) {
      throw new Error("Your puzzles.json file is empty or invalid.");
    }

    initializeGame();

  } catch (error) {
    console.error("WORDelikula loading error:", error);

    puzzleDateElement.textContent = "ERROR LOADING GAME";
    showMessage(
      "Unable to load the game. Check films.json and puzzles.json."
    );
  }
}

/* =========================================================
   INITIALIZE GAME
   ========================================================= */

function initializeGame() {
  const today = getLocalDateString();

  const todayPuzzle = puzzles.find(puzzle => puzzle.date === today);

  if (!todayPuzzle) {
    puzzleDateElement.textContent = "NO PUZZLE AVAILABLE";

    searchInput.disabled = true;

    showMessage("There is no puzzle scheduled for today.");
    renderPreviousPuzzles();
    return;
  }

  loadPuzzle(todayPuzzle);
  renderPreviousPuzzles();
}

function findFilmById(filmId) {
  return films.find(film =>
    String(film.id) === String(filmId)
  );
}

function loadPuzzle(puzzle, isArchive = false) {
  const film = findFilmById(puzzle.filmId);

  if (!film) {
    showMessage(
      `Could not find film ID ${puzzle.filmId} in films.json.`
    );

    return;
  }

  currentPuzzle = puzzle;
  answerFilm = film;
  currentPuzzleDate = puzzle.date;

  guesses = [];
  gameFinished = false;

  resultsBody.innerHTML = "";
  winSection.classList.add("hidden");

  guessCountElement.textContent = "0";

  searchInput.value = "";
  searchInput.disabled = false;

  hideSuggestions();

  puzzleDateElement.textContent =
    `PUZZLE #${puzzle.puzzle_number} · ${puzzle.date}`;

  showMessage(
    isArchive
      ? "Viewing an archived puzzle."
      : ""
  );

  renderEmptyRows();
  updateArchiveStats();
}

/* =========================================================
   EMPTY GRID
   ========================================================= */

function renderEmptyRows() {
  resultsBody.innerHTML = "";

  for (let i = 0; i < MAX_GUESSES; i++) {
    const row = document.createElement("tr");

    for (let j = 0; j < 8; j++) {
      const cell = document.createElement("td");
      cell.className = "empty";
      row.appendChild(cell);
    }

    resultsBody.appendChild(row);
  }
}

/* =========================================================
   SEARCH AND AUTOCOMPLETE
   ========================================================= */

function searchFilms(query) {
  const normalizedQuery = normalizeText(query);

  if (!normalizedQuery) {
    return [];
  }

  return films
    .filter(film => {
      return getAllFilmTitles(film).some(title =>
        normalizeText(title).includes(normalizedQuery)
      );
    })
    .sort((a, b) => {
      const aTitle = normalizeText(getFilmTitle(a));
      const bTitle = normalizeText(getFilmTitle(b));

      const aStarts = aTitle.startsWith(normalizedQuery);
      const bStarts = bTitle.startsWith(normalizedQuery);

      if (aStarts && !bStarts) return -1;
      if (!aStarts && bStarts) return 1;

      return aTitle.localeCompare(bTitle);
    })
    .slice(0, 12);
}

function showSuggestions(results) {
  suggestionsBox.innerHTML = "";
  activeSuggestions = results;
  selectedSuggestionIndex = -1;

  if (!results.length) {
    suggestionsBox.innerHTML = `
      <div class="suggestion-empty">
        No films found.
      </div>
    `;
    return;
  }

  results.forEach((film, index) => {
    const button = document.createElement("button");

    button.type = "button";
    button.className = "suggestion-item";
    button.setAttribute("role", "option");
    button.dataset.index = index;

    const title = document.createElement("span");
    title.className = "suggestion-title";
    title.textContent = getFilmTitle(film);

    const year = document.createElement("small");
    year.className = "suggestion-year";
    year.textContent = getYear(film) || "Year unknown";

    button.appendChild(title);
    button.appendChild(year);

    button.addEventListener("pointerdown", event => {
      event.preventDefault();
      selectFilm(film);
    });

    suggestionsBox.appendChild(button);
  });
}

function hideSuggestions() {
  suggestionsBox.innerHTML = "";
  activeSuggestions = [];
  selectedSuggestionIndex = -1;
}

searchInput.addEventListener("input", () => {
  if (gameFinished || !answerFilm) return;

  const query = searchInput.value.trim();

  if (!query) {
    hideSuggestions();
    return;
  }

  const results = searchFilms(query);
  showSuggestions(results);
});

searchInput.addEventListener("keydown", event => {
  if (!activeSuggestions.length) return;

  if (event.key === "ArrowDown") {
    event.preventDefault();

    selectedSuggestionIndex = Math.min(
      selectedSuggestionIndex + 1,
      activeSuggestions.length - 1
    );

    highlightSuggestion();
  }

  if (event.key === "ArrowUp") {
    event.preventDefault();

    selectedSuggestionIndex = Math.max(
      selectedSuggestionIndex - 1,
      0
    );

    highlightSuggestion();
  }

  if (event.key === "Enter") {
    event.preventDefault();

    if (selectedSuggestionIndex >= 0) {
      selectFilm(activeSuggestions[selectedSuggestionIndex]);
    } else if (activeSuggestions.length === 1) {
      selectFilm(activeSuggestions[0]);
    }
  }

  if (event.key === "Escape") {
    hideSuggestions();
  }
});

function highlightSuggestion() {
  const buttons = suggestionsBox.querySelectorAll(".suggestion-item");

  buttons.forEach((button, index) => {
    button.classList.toggle(
      "active",
      index === selectedSuggestionIndex
    );

    if (index === selectedSuggestionIndex) {
      button.scrollIntoView({ block: "nearest" });
    }
  });
}

document.addEventListener("click", event => {
  if (!event.target.closest(".search-wrapper")) {
    hideSuggestions();
  }
});

/* =========================================================
   SELECT FILM
   ========================================================= */

function selectFilm(film) {
  if (gameFinished || !answerFilm) return;

  const alreadyGuessed = guesses.some(
    guess => String(guess.id) === String(film.id)
  );

  if (alreadyGuessed) {
    showMessage("You already guessed that film!");
    searchInput.value = "";
    hideSuggestions();
    return;
  }

  guesses.push(film);

  searchInput.value = "";
  hideSuggestions();

  updateGuessCounter();
  renderGuess(film);

  if (String(film.id) === String(answerFilm.id)) {
    finishGame(true);
    return;
  }

  if (guesses.length >= MAX_GUESSES) {
    finishGame(false);
  } else {
    showMessage("");
  }
}

/* =========================================================
   COMPARISON LOGIC
   ========================================================= */

function compareYear(guess, answer) {
  const guessYear = getYear(guess);
  const answerYear = getYear(answer);

  if (guessYear === null || answerYear === null) {
    return {
      status: "no-match",
      value: guessYear ?? "NONE",
      subtitle: "NO MATCH"
    };
  }

  if (guessYear === answerYear) {
    return {
      status: "correct",
      value: guessYear,
      subtitle: "EXACT MATCH"
    };
  }

  const difference = Math.abs(guessYear - answerYear);
  const arrow = guessYear < answerYear ? "↑" : "↓";

  if (difference <= 3) {
    return {
      status: "near",
      value: `${guessYear}<br>${arrow}`,
      subtitle: "CLOSE"
    };
  }

  return {
    status: "no-match",
    value: `${guessYear}<br>${arrow}`,
    subtitle: "NO MATCH"
  };
}

function compareRuntime(guess, answer) {
  const guessRuntime = getRuntime(guess);
  const answerRuntime = getRuntime(answer);

  if (guessRuntime === null || answerRuntime === null) {
    return {
      status: "no-match",
      value: guessRuntime === null ? "NONE" : `${guessRuntime} min`,
      subtitle: "NO MATCH"
    };
  }

  if (guessRuntime === answerRuntime) {
    return {
      status: "correct",
      value: `${guessRuntime} min`,
      subtitle: "EXACT MATCH"
    };
  }

  const difference = Math.abs(guessRuntime - answerRuntime);
  const arrow = guessRuntime < answerRuntime ? "↑" : "↓";

  if (difference <= 10) {
    return {
      status: "close",
      value: `${guessRuntime} min<br>${arrow}`,
      subtitle: "CLOSE"
    };
  }

  if (difference <= 20) {
    return {
      status: "near",
      value: `${guessRuntime} min<br>${arrow}`,
      subtitle: "NEAR"
    };
  }

  return {
    status: "no-match",
    value: `${guessRuntime} min<br>${arrow}`,
    subtitle: "NO MATCH"
  };
}

/*
  For genre, director, writer and production:
  - If there are common values, show the common values in green.
  - If there are no common values, show the guessed film's
    actual values in gray.
  - If the guessed film has no value, show NONE.
*/

function compareList(guessValues, answerValues) {
  const common = getCommonValues(guessValues, answerValues);

  if (common.length > 0) {
    return {
      status: "correct",
      value: common.join(", "),
      subtitle: "COMMON VALUE"
    };
  }

  return {
    status: "no-match",
    value: guessValues.length ? guessValues.join(", ") : "NONE",
    subtitle: "NO COMMON VALUE"
  };
}

/*
  Common actors:
  - 0 common actors = NONE
  - 1 common actor = show the actor's name
  - More than 1 common actor = EVERYONE
*/

function compareActors(guessValues, answerValues) {
  const common = getCommonValues(guessValues, answerValues);

  if (common.length === 0) {
    return {
      status: "no-match",
      value: "NONE",
      subtitle: "NO COMMON VALUE"
    };
  }

  if (common.length === 1) {
    return {
      status: "correct",
      value: common[0],
      subtitle: "COMMON VALUE"
    };
  }

  return {
    status: "correct",
    value: "EVERYONE",
    subtitle: "COMMON VALUE"
  };
}

/* =========================================================
   CREATE TABLE CELL
   ========================================================= */

function createCell(value, status = "no-match", subtitle = "") {
  const cell = document.createElement("td");
  cell.className = status;

  const valueElement = document.createElement("span");
  valueElement.className = "cell-value";

  // Values are escaped before adding line breaks.
  valueElement.innerHTML = escapeHTML(value).replace(/\n/g, "<br>");

  cell.appendChild(valueElement);

  if (subtitle) {
    const subtitleElement = document.createElement("span");
    subtitleElement.className = "cell-subtitle";
    subtitleElement.textContent = subtitle;
    cell.appendChild(subtitleElement);
  }

  return cell;
}

/* =========================================================
   RENDER GUESS
   ========================================================= */

function renderGuess(guess) {
  const row = document.createElement("tr");

  // FILM
  const filmCell = document.createElement("td");
  filmCell.className = "film-cell";
  filmCell.textContent = getFilmTitle(guess);
  row.appendChild(filmCell);

  // YEAR
  const yearResult = compareYear(guess, answerFilm);
  row.appendChild(
    createCell(yearResult.value, yearResult.status, yearResult.subtitle)
  );

  // GENRE
  const genreResult = compareList(
    getGenres(guess),
    getGenres(answerFilm)
  );
  row.appendChild(
    createCell(genreResult.value, genreResult.status, genreResult.subtitle)
  );

  // DIRECTOR
  const directorResult = compareList(
    getDirectors(guess),
    getDirectors(answerFilm)
  );
  row.appendChild(
    createCell(
      directorResult.value,
      directorResult.status,
      directorResult.subtitle
    )
  );

  // WRITER
  const writerResult = compareList(
    getWriters(guess),
    getWriters(answerFilm)
  );
  row.appendChild(
    createCell(writerResult.value, writerResult.status, writerResult.subtitle)
  );

  // RUNTIME
  const runtimeResult = compareRuntime(guess, answerFilm);
  row.appendChild(
    createCell(
      runtimeResult.value,
      runtimeResult.status,
      runtimeResult.subtitle
    )
  );

  // COMMON ACTOR
  const actorResult = compareActors(
    getCast(guess),
    getCast(answerFilm)
  );
  row.appendChild(
    createCell(actorResult.value, actorResult.status, actorResult.subtitle)
  );

  // PRODUCTION COMPANY
  const productionResult = compareList(
    getProductionCompanies(guess),
    getProductionCompanies(answerFilm)
  );
  row.appendChild(
    createCell(
      productionResult.value,
      productionResult.status,
      productionResult.subtitle
    )
  );

  /*
    Replace the next empty row with the actual guess.
    This keeps exactly 8 rows visible.
  */

  const emptyRows = resultsBody.querySelectorAll("tr");
  const targetRow = emptyRows[guesses.length - 1];

  if (targetRow) {
    targetRow.replaceWith(row);
  } else {
    resultsBody.appendChild(row);
  }
}

/* =========================================================
   GUESS COUNTER
   ========================================================= */

function updateGuessCounter() {
  guessCountElement.textContent = guesses.length;
}

/* =========================================================
   END GAME
   ========================================================= */

function finishGame(won) {
  gameFinished = true;
  searchInput.disabled = true;
  hideSuggestions();

  winSection.classList.remove("hidden");

  if (won) {
    endHeading.textContent = "YOU GOT IT!";
    endDescription.textContent =
      `You identified the mystery film in ${guesses.length} ${
        guesses.length === 1 ? "guess" : "guesses"
      }!`;
  } else {
    endHeading.textContent = "BETTER LUCK NEXT TIME!";
    endDescription.textContent =
      `You used all ${MAX_GUESSES} guesses.`;
  }

  answerTitle.textContent = getFilmTitle(answerFilm);

  savePuzzleResult(won);

  winSection.scrollIntoView({
    behavior: "smooth",
    block: "center"
  });

  updateArchiveStats();
}

/* =========================================================
   SAVE PUZZLE PROGRESS
   ========================================================= */

function getProgressKey(date) {
  return `wordelikula-progress-${date}`;
}

function savePuzzleResult(won) {
  const result = {
    solved: true,
    won,
    guesses: guesses.length,
    answer: getFilmTitle(answerFilm)
  };

  localStorage.setItem(
    getProgressKey(currentPuzzleDate),
    JSON.stringify(result)
  );
}

function getPuzzleProgress(date) {
  try {
    const saved = localStorage.getItem(getProgressKey(date));
    return saved ? JSON.parse(saved) : null;
  } catch {
    return null;
  }
}

/* =========================================================
   SHARE RESULT
   ========================================================= */

shareButton.addEventListener("click", async () => {
  if (!currentPuzzle || !answerFilm) return;

  const won = guesses.some(
    guess => String(guess.id) === String(answerFilm.id)
  );

  const resultText = [
    `WORDelikula #${currentPuzzle.puzzle_number}`,
    won
      ? `Solved in ${guesses.length}/${MAX_GUESSES} guesses!`
      : `Failed to solve in ${MAX_GUESSES} guesses.`,
    "",
    `The mystery film was: ${getFilmTitle(answerFilm)}`,
    "",
    "A Filipino Film Guessing Game"
  ].join("\n");

  try {
    if (navigator.share) {
      await navigator.share({
        title: "WORDelikula",
        text: resultText
      });
    } else if (navigator.clipboard) {
      await navigator.clipboard.writeText(resultText);
      showMessage("Result copied to clipboard!");
    } else {
      showMessage("Sharing is not supported on this browser.");
    }
  } catch (error) {
    if (error.name !== "AbortError") {
      console.error("Share error:", error);
      showMessage("Unable to share your result.");
    }
  }
});

/* =========================================================
   PREVIOUS PUZZLES DRAWER
   ========================================================= */

function openDrawer() {
  drawerOverlay.classList.add("active");
  previousDrawer.classList.add("active");
  document.body.style.overflow = "hidden";

  renderPreviousPuzzles();
}

function closeDrawer() {
  drawerOverlay.classList.remove("active");
  previousDrawer.classList.remove("active");
  document.body.style.overflow = "";
}

previousPuzzlesBtn.addEventListener("click", openDrawer);
closeDrawerBtn.addEventListener("click", closeDrawer);
drawerOverlay.addEventListener("click", closeDrawer);

document.addEventListener("keydown", event => {
  if (event.key === "Escape") {
    closeDrawer();
  }
});

/* =========================================================
   PREVIOUS PUZZLES LIST
   ========================================================= */

function renderPreviousPuzzles() {
  previousPuzzleList.innerHTML = "";

  const sortedPuzzles = [...puzzles].sort((a, b) =>
    b.date.localeCompare(a.date)
  );

  totalPuzzlesElement.textContent = sortedPuzzles.length;

  const solvedCount = sortedPuzzles.filter(puzzle => {
    return Boolean(getPuzzleProgress(puzzle.date)?.solved);
  }).length;

  solvedPuzzlesElement.textContent = solvedCount;

  if (!sortedPuzzles.length) {
    previousPuzzleList.innerHTML = `
      <p class="archive-empty">No puzzles available yet.</p>
    `;
    return;
  }

  sortedPuzzles.forEach(puzzle => {
    const progress = getPuzzleProgress(puzzle.date);
    const isSolved = Boolean(progress?.solved);
    const isCurrent = puzzle.date === currentPuzzleDate;

    const button = document.createElement("button");
    button.type = "button";
    button.className = "previous-puzzle-item";

    if (isCurrent) {
      button.classList.add("selected");
    }

    const info = document.createElement("div");
    info.className = "puzzle-info";

    const title = document.createElement("strong");
    title.textContent = `Puzzle #${puzzle.puzzle_number}`;

    const date = document.createElement("span");
    date.textContent = formatPuzzleDate(puzzle.date);

    info.appendChild(title);
    info.appendChild(date);

    const status = document.createElement("span");
    status.className = "puzzle-status";

    if (isSolved) {
      status.textContent = "SOLVED · VIEW";
    } else {
      status.textContent = isCurrent ? "CURRENT · VIEW" : "PLAY · VIEW";
      status.classList.add("not-solved");
    }

    button.appendChild(info);
    button.appendChild(status);

    button.addEventListener("click", () => {
      loadPuzzle(puzzle, true);
      closeDrawer();

      window.scrollTo({
        top: 0,
        behavior: "smooth"
      });
    });

    previousPuzzleList.appendChild(button);
  });
}

function updateArchiveStats() {
  if (!puzzles.length) return;

  const solvedCount = puzzles.filter(puzzle => {
    return Boolean(getPuzzleProgress(puzzle.date)?.solved);
  }).length;

  totalPuzzlesElement.textContent = puzzles.length;
  solvedPuzzlesElement.textContent = solvedCount;
}

/* =========================================================
   MESSAGE
   ========================================================= */

function showMessage(message) {
  messageElement.textContent = message || "";
}

/* =========================================================
   START
   ========================================================= */

loadDatabase();
