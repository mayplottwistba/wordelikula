
const FILMS_URL = "data/films.json";
const PUZZLES_URL = "data/puzzles.json";
const MAX_GUESSES = 8;
const STORAGE_KEY = "wordelikulaProgress";

let films = [];
let puzzles = [];
let currentPuzzle = null;
let answer = null;
let guesses = [];
let gameOver = false;

const $ = id => document.getElementById(id);

const searchInput = $("film-search");
const suggestionsBox = $("suggestions");
const resultsBody = $("results-body");
const guessCount = $("guess-count");
const message = $("message");

const drawer = $("previousPuzzlesDrawer");
const overlay = $("drawerOverlay");


// ==========================================
// DATE AND STORAGE HELPERS
// ==========================================

function getLocalDate() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

function formatDate(dateString) {
  return new Date(`${dateString}T00:00:00`).toLocaleDateString(
    "en-PH",
    {
      month: "long",
      day: "numeric",
      year: "numeric"
    }
  );
}

function getProgress() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
  } catch {
    return {};
  }
}

function saveProgress() {
  if (!currentPuzzle) return;

  const progress = getProgress();

  progress[currentPuzzle.date] = {
    guesses: guesses.map(String),
    gameOver
  };

  localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
}

function getPuzzleProgress(date) {
  return getProgress()[date] || {
    guesses: [],
    gameOver: false
  };
}

function isPuzzleSolved(puzzle) {
  const progress = getPuzzleProgress(puzzle.date);

  if (!progress.gameOver) return false;

  return (progress.guesses || []).some(
    id => String(id) === String(puzzle.filmId)
  );
}


// ==========================================
// LOAD DATABASE
// ==========================================

async function initializeGame() {
  try {
    message.textContent = "Loading puzzles...";

    const [filmsResponse, puzzlesResponse] = await Promise.all([
      fetch(FILMS_URL, { cache: "no-store" }),
      fetch(PUZZLES_URL, { cache: "no-store" })
    ]);

    if (!filmsResponse.ok) {
      throw new Error(`Could not load ${FILMS_URL}`);
    }

    if (!puzzlesResponse.ok) {
      throw new Error(`Could not load ${PUZZLES_URL}`);
    }

    const filmsData = await filmsResponse.json();
    const puzzlesData = await puzzlesResponse.json();

    // Supports an array or { films: [...] }.
    films = Array.isArray(filmsData)
      ? filmsData
      : filmsData.films || [];

    // Supports an array or { puzzles: [...] }.
    puzzles = Array.isArray(puzzlesData)
      ? puzzlesData
      : puzzlesData.puzzles || [];

    if (!films.length) {
      throw new Error("No films found in films.json.");
    }

    if (!puzzles.length) {
      throw new Error("No puzzles found in puzzles.json.");
    }

    puzzles = puzzles
      .filter(puzzle =>
        puzzle &&
        puzzle.date &&
        puzzle.filmId !== undefined &&
        puzzle.filmId !== null
      )
      .sort((a, b) => b.date.localeCompare(a.date));

    const today = getLocalDate();

    const dailyPuzzle = puzzles.find(
      puzzle => puzzle.date === today
    );

    const latestPuzzle = dailyPuzzle ||
      puzzles.find(puzzle => puzzle.date <= today);

    if (!latestPuzzle) {
      $("puzzle-date").textContent = "NO PUZZLE AVAILABLE";
      message.textContent = "No puzzle is available yet.";
      return;
    }

    startPuzzle(latestPuzzle);

    searchInput.disabled = false;
    renderPreviousPuzzles();

  } catch (error) {
    console.error("WORDelikula loading error:", error);
    message.textContent = "Error loading game. Check your JSON files.";
  }
}


// ==========================================
// START / LOAD A PUZZLE
// ==========================================

function startPuzzle(puzzle) {
  currentPuzzle = puzzle;

  answer = films.find(
    film => String(film.id) === String(puzzle.filmId)
  );

  if (!answer) {
    console.error("Mystery film not found:", puzzle.filmId);
    message.textContent = "Mystery film not found in films.json.";
    searchInput.disabled = true;
    return;
  }

  const progress = getPuzzleProgress(puzzle.date);

  guesses = (progress.guesses || [])
    .map(id => films.find(film => String(film.id) === String(id)))
    .filter(Boolean)
    .slice(0, MAX_GUESSES);

  gameOver = Boolean(progress.gameOver);

  $("puzzle-date").textContent =
    `PUZZLE #${puzzle.puzzle_number ?? "—"} · ${puzzle.date}`;

  $("win-section").classList.add("hidden");

  message.textContent = "";
  searchInput.value = "";
  suggestionsBox.innerHTML = "";
  suggestionsBox.classList.remove("active");

  initializeGrid();

  // Rebuild previously saved guesses.
  guesses.forEach((film, index) => {
    renderGuess(film, index);
  });

  guessCount.textContent = guesses.length;

  if (gameOver) {
    searchInput.disabled = true;

    const won = guesses.some(
      film => String(film.id) === String(answer.id)
    );

    showEndSection(won);
  } else {
    searchInput.disabled = false;
    searchInput.focus();
  }

  renderPreviousPuzzles();
  window.scrollTo({ top: 0, behavior: "smooth" });
}


// ==========================================
// GRID
// ==========================================

function initializeGrid() {
  resultsBody.innerHTML = "";

  for (let i = 0; i < MAX_GUESSES; i++) {
    const row = document.createElement("tr");
    row.className = "guess-row";

    for (let j = 0; j < 8; j++) {
      const cell = document.createElement("td");
      cell.className = "empty";
      row.appendChild(cell);
    }

    resultsBody.appendChild(row);
  }

  guessCount.textContent = "0";
}


// ==========================================
// FILM DATA HELPERS
// ==========================================

function getTitle(film) {
  return film.philippineTitle ||
    film.title ||
    film.originalTitle ||
    "Untitled Film";
}

function getYear(film) {
  const value = film.year ??
    (film.releaseDate ? film.releaseDate.substring(0, 4) : null);

  const year = Number(value);

  return Number.isFinite(year) && year > 0 ? year : null;
}

function getRuntime(film) {
  const value = film.runtimeMinutes ?? film.runtime;
  const runtime = Number(value);

  return Number.isFinite(runtime) && runtime > 0 ? runtime : null;
}

function getNames(items) {
  if (!Array.isArray(items)) return [];

  return [...new Set(
    items.map(item => {
      if (typeof item === "string") return item.trim();
      return item?.name?.trim() || "";
    }).filter(Boolean)
  )];
}

function getGenres(film) {
  return getNames(film.genres);
}

function getDirectors(film) {
  return getNames(film.director);
}

function getWriters(film) {
  return getNames(film.writers);
}

function getActors(film) {
  return getNames(film.cast);
}

function getProductionCompanies(film) {
  return getNames(
    film.productionCompanies ||
    film.production_companies ||
    film.companies
  );
}


// ==========================================
// COMMON VALUES
// ==========================================

function findCommon(guessValues, answerValues) {
  const answerMap = new Map(
    answerValues.map(value => [
      value.toLowerCase().trim(),
      value
    ])
  );

  return [...new Set(
    guessValues
      .filter(value => answerMap.has(value.toLowerCase().trim()))
      .map(value => answerMap.get(value.toLowerCase().trim()))
  )];
}

function compareCategory(guessValues, answerValues, isActor = false) {
  const common = findCommon(guessValues, answerValues);

  if (common.length) {
    return {
      status: "correct",
      value: common.join(", "),
      subtitle: "COMMON VALUE"
    };
  }

  return {
    status: "no-match",
    value: isActor ? "NONE" : "NONE",
    subtitle: "NO COMMON VALUE"
  };
}


// ==========================================
// YEAR COMPARISON
// ==========================================

function getDirection(guessValue, answerValue) {
  if (guessValue === answerValue) return "EXACT MATCH";
  return answerValue > guessValue ? "↑" : "↓";
}

function compareYear(guessYear, answerYear) {
  if (guessYear === null || answerYear === null) {
    return {
      status: "no-match",
      value: guessYear ?? "N/A",
      subtitle: "YEAR N/A"
    };
  }

  const difference = Math.abs(guessYear - answerYear);

  let status = "no-match";

  if (difference === 0) {
    status = "correct";
  } else if (difference <= 3) {
    status = "near";
  }

  return {
    status,
    value: guessYear,
    subtitle: getDirection(guessYear, answerYear)
  };
}


// ==========================================
// RUNTIME COMPARISON
// ==========================================

function compareRuntime(guessRuntime, answerRuntime) {
  if (guessRuntime === null || answerRuntime === null) {
    return {
      status: "no-match",
      value: guessRuntime ?? "N/A",
      subtitle: "RUNTIME N/A"
    };
  }

  const difference = Math.abs(guessRuntime - answerRuntime);

  let status = "no-match";

  if (difference === 0) {
    status = "correct";
  } else if (difference <= 10) {
    status = "close";
  } else if (difference <= 20) {
    status = "near";
  }

  return {
    status,
    value: `${guessRuntime} min`,
    subtitle: getDirection(guessRuntime, answerRuntime)
  };
}


// ==========================================
// COMPARE FILMS
// ==========================================

function compareFilms(guess, target) {
  return {
    year: compareYear(getYear(guess), getYear(target)),

    genre: compareCategory(
      getGenres(guess),
      getGenres(target)
    ),

    director: compareCategory(
      getDirectors(guess),
      getDirectors(target)
    ),

    writer: compareCategory(
      getWriters(guess),
      getWriters(target)
    ),

    runtime: compareRuntime(
      getRuntime(guess),
      getRuntime(target)
    ),

    actor: compareCategory(
      getActors(guess),
      getActors(target),
      true
    ),

    production: compareCategory(
      getProductionCompanies(guess),
      getProductionCompanies(target)
    )
  };
}


// ==========================================
// RENDER GUESS
// ==========================================

function renderGuess(film, rowIndex) {
  const comparison = compareFilms(film, answer);
  const row = resultsBody.children[rowIndex];

  if (!row) return;

  const results = [
    {
      value: getTitle(film),
      subtitle: "",
      status: "film-cell"
    },
    comparison.year,
    comparison.genre,
    comparison.director,
    comparison.writer,
    comparison.runtime,
    comparison.actor,
    comparison.production
  ];

  row.innerHTML = "";

  results.forEach((result, index) => {
    const cell = document.createElement("td");

    cell.className = index === 0
      ? "film-cell"
      : result.status;

    const value = document.createElement("span");
    value.className = "cell-value";
    value.textContent = result.value;

    cell.appendChild(value);

    if (result.subtitle) {
      const subtitle = document.createElement("span");
      subtitle.className = "cell-subtitle";
      subtitle.textContent = result.subtitle;
      cell.appendChild(subtitle);
    }

    row.appendChild(cell);
  });
}


// ==========================================
// AUTOCOMPLETE
// ==========================================

searchInput.addEventListener("input", () => {
  const query = searchInput.value.trim().toLowerCase();

  suggestionsBox.innerHTML = "";

  if (query.length < 2 || gameOver) {
    suggestionsBox.classList.remove("active");
    return;
  }

  const results = films
    .filter(film => {
      const alreadyGuessed = guesses.some(
        item => String(item.id) === String(film.id)
      );

      if (alreadyGuessed) return false;

      const searchable = [
        film.title,
        film.originalTitle,
        film.philippineTitle
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      return searchable.includes(query);
    })
    .sort((a, b) => {
      const titleA = getTitle(a).toLowerCase();
      const titleB = getTitle(b).toLowerCase();

      const startsA = titleA.startsWith(query) ? 0 : 1;
      const startsB = titleB.startsWith(query) ? 0 : 1;

      return startsA - startsB || titleA.localeCompare(titleB);
    })
    .slice(0, 12);

  if (!results.length) {
    const empty = document.createElement("div");
    empty.className = "suggestion-item";
    empty.textContent = "No films found.";
    suggestionsBox.appendChild(empty);
  } else {
    results.forEach(film => {
      const item = document.createElement("div");
      item.className = "suggestion-item";

      const title = document.createElement("span");
      title.className = "suggestion-title";
      title.textContent = getTitle(film);

      const year = document.createElement("span");
      year.className = "suggestion-year";
      year.textContent = getYear(film) ?? "Year N/A";

      item.append(title, year);

      item.addEventListener("click", () => {
        submitGuess(film);
      });

      suggestionsBox.appendChild(item);
    });
  }

  suggestionsBox.classList.add("active");
});

searchInput.addEventListener("keydown", event => {
  if (event.key === "Enter") {
    event.preventDefault();

    const firstSuggestion =
      suggestionsBox.querySelector(".suggestion-item");

    if (firstSuggestion && !gameOver) {
      firstSuggestion.click();
    }
  }

  if (event.key === "Escape") {
    suggestionsBox.classList.remove("active");
  }
});

document.addEventListener("click", event => {
  if (!event.target.closest(".search-wrapper")) {
    suggestionsBox.classList.remove("active");
  }
});


// ==========================================
// SUBMIT GUESS
// ==========================================

function submitGuess(film) {
  if (gameOver || !film) return;

  const alreadyGuessed = guesses.some(
    item => String(item.id) === String(film.id)
  );

  if (alreadyGuessed) {
    showMessage("You've already guessed this film!");
    return;
  }

  const rowIndex = guesses.length;

  guesses.push(film);

  renderGuess(film, rowIndex);

  guessCount.textContent = guesses.length;

  searchInput.value = "";
  suggestionsBox.innerHTML = "";
  suggestionsBox.classList.remove("active");

  showMessage("");
  saveProgress();

  if (String(film.id) === String(answer.id)) {
    finishGame(true);
    return;
  }

  if (guesses.length >= MAX_GUESSES) {
    finishGame(false);
    return;
  }

  searchInput.focus();
}


// ==========================================
// FINISH GAME
// ==========================================

function finishGame(won) {
  gameOver = true;
  searchInput.disabled = true;

  suggestionsBox.classList.remove("active");

  saveProgress();
  showEndSection(won);
  renderPreviousPuzzles();
}

function showEndSection(won) {
  const winSection = $("win-section");

  const heading = winSection.querySelector("h2");
  const icon = winSection.querySelector(".win-icon");
  const description = winSection.querySelector("p");

  heading.textContent = won ? "YOU GOT IT!" : "GAME OVER!";
  icon.textContent = "✦";

  description.textContent = won
    ? "The mystery film was:"
    : "Better luck next time! The mystery film was:";

  $("answer-title").textContent = getTitle(answer);

  $("win-description").textContent = won
    ? `You identified the mystery film in ${guesses.length} ${
        guesses.length === 1 ? "guess" : "guesses"
      }!`
    : `You used all ${MAX_GUESSES} guesses.`;

  winSection.classList.remove("hidden");
}


// ==========================================
// SHARE RESULTS
// ==========================================

function generateShareText() {
  if (!currentPuzzle) return "";

  const won = guesses.some(
    film => String(film.id) === String(answer.id)
  );

  const squares = guesses.map(film => {
    if (String(film.id) === String(answer.id)) return "🟩";

    const result = compareFilms(film, answer);
    const statuses = [
      result.year.status,
      result.genre.status,
      result.director.status,
      result.writer.status,
      result.runtime.status,
      result.actor.status,
      result.production.status
    ];

    if (statuses.every(status => status === "correct")) return "🟩";
    if (statuses.includes("close")) return "🟨";
    if (statuses.includes("near")) return "🟧";
    return "⬜";
  });

  return [
    `WORDelikula #${currentPuzzle.puzzle_number ?? ""}`,
    `${currentPuzzle.date}`,
    "",
    ...squares,
    "",
    won
      ? `Solved in ${guesses.length}/${MAX_GUESSES} guesses!`
      : `X/${MAX_GUESSES}`,
    "A Filipino Film Guessing Game"
  ].join("\n");
}

$("shareBtn").addEventListener("click", async () => {
  const text = generateShareText();

  try {
    await navigator.clipboard.writeText(text);

    $("shareBtn").textContent = "COPIED!";

    setTimeout(() => {
      $("shareBtn").textContent = "SHARE";
    }, 1800);

  } catch (error) {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    document.body.appendChild(textarea);
    textarea.select();
    document.execCommand("copy");
    textarea.remove();

    $("shareBtn").textContent = "COPIED!";

    setTimeout(() => {
      $("shareBtn").textContent = "SHARE";
    }, 1800);
  }
});


// ==========================================
// MESSAGES
// ==========================================

function showMessage(text) {
  message.textContent = text;
}


// ==========================================
// PREVIOUS PUZZLES DRAWER
// ==========================================

function openDrawer() {
  drawer.classList.add("active");
  overlay.classList.add("active");
  document.body.style.overflow = "hidden";
  renderPreviousPuzzles();
}

function closeDrawer() {
  drawer.classList.remove("active");
  overlay.classList.remove("active");
  document.body.style.overflow = "";
}

$("previousPuzzlesBtn").addEventListener("click", openDrawer);
$("closeDrawerBtn").addEventListener("click", closeDrawer);
overlay.addEventListener("click", closeDrawer);

document.addEventListener("keydown", event => {
  if (event.key === "Escape") closeDrawer();
});


// ==========================================
// RENDER PREVIOUS PUZZLES
// ==========================================

function renderPreviousPuzzles() {
  const list = $("previousPuzzleList");
  list.innerHTML = "";

  const today = getLocalDate();

  const availablePuzzles = puzzles
    .filter(puzzle => puzzle.date <= today)
    .sort((a, b) => b.date.localeCompare(a.date));

  const solvedCount = availablePuzzles.filter(
    puzzle => isPuzzleSolved(puzzle)
  ).length;

  $("totalPuzzles").textContent = availablePuzzles.length;
  $("solvedPuzzles").textContent = solvedCount;

  if (!availablePuzzles.length) {
    const empty = document.createElement("p");
    empty.className = "archive-empty";
    empty.textContent = "No previous puzzles available.";
    list.appendChild(empty);
    return;
  }

  availablePuzzles.forEach((puzzle, index) => {
    const solved = isPuzzleSolved(puzzle);

    const item = document.createElement("button");
    item.type = "button";
    item.className = "previous-puzzle-item";

    if (currentPuzzle?.date === puzzle.date) {
      item.classList.add("selected");
    }

    const info = document.createElement("div");
    info.className = "puzzle-info";

    const title = document.createElement("strong");
    title.textContent =
      `Puzzle #${puzzle.puzzle_number ?? index + 1}`;

    const date = document.createElement("span");
    date.textContent = formatDate(puzzle.date);

    info.append(title, date);

    const status = document.createElement("span");
    status.className = "puzzle-status";

    if (solved) {
      status.textContent = "SOLVED · VIEW";
    } else {
      status.textContent = "PLAY";
      status.classList.add("not-solved");
    }

    item.append(info, status);

    item.addEventListener("click", () => {
      closeDrawer();
      startPuzzle(puzzle);
    });

    list.appendChild(item);
  });
}


// ==========================================
// START GAME
// ==========================================

initializeGame();
