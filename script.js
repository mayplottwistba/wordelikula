
const FILMS_URL = "data/films.json";
const PUZZLES_URL = "data/puzzles.json";

// GAME DATA
let films = [];
let puzzles = [];
let answer = null;
let guesses = [];
let selectedFilm = null;
let gameOver = false;

// ELEMENTS
const searchInput = document.getElementById("film-search");
const suggestionsBox = document.getElementById("suggestions");
const resultsBody = document.getElementById("results-body");
const guessCount = document.getElementById("guess-count");
const message = document.getElementById("message");

// --------------------------------------------------
// INITIALIZE GAME
// --------------------------------------------------

async function initializeGame() {
  try {
    const [filmsResponse, puzzlesResponse] = await Promise.all([
      fetch(FILMS_URL),
      fetch(PUZZLES_URL)
    ]);

    if (!filmsResponse.ok || !puzzlesResponse.ok) {
      throw new Error("Unable to load game databases.");
    }

    const filmsData = await filmsResponse.json();
    const puzzlesData = await puzzlesResponse.json();

    // Accept either an array or a single film object.
    films = Array.isArray(filmsData) ? filmsData : [filmsData];

    puzzles = Array.isArray(puzzlesData)
      ? puzzlesData
      : puzzlesData.puzzles || [];

    const today = getLocalDate();

    const dailyPuzzle = puzzles.find(p => p.date === today);

    if (!dailyPuzzle) {
      showMessage("No puzzle available for today yet.");
      document.getElementById("puzzle-date").textContent =
        "NO PUZZLE AVAILABLE";
      return;
    }

    answer = films.find(
      film => String(film.id) === String(dailyPuzzle.filmId)
    );

    if (!answer) {
      throw new Error(
        "The mystery film ID was not found in films.json."
      );
    }

    document.getElementById("puzzle-date").textContent =
      `PUZZLE #${dailyPuzzle.puzzle_number} · ${today}`;

    searchInput.disabled = false;
    searchInput.focus();

  } catch (error) {
    console.error(error);
    showMessage("Error loading game. Check your JSON files.");
  }
}

// --------------------------------------------------
// DATE
// --------------------------------------------------

function getLocalDate() {
  const now = new Date();

  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

// --------------------------------------------------
// FILM DATA HELPERS
// --------------------------------------------------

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

  return Number.isFinite(runtime) && runtime > 0
    ? runtime
    : null;
}

function getNames(items) {
  if (!Array.isArray(items)) return [];

  return [...new Set(
    items
      .map(item => {
        if (typeof item === "string") return item.trim();
        return item?.name?.trim() || "";
      })
      .filter(Boolean)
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
  return getNames(film.productionCompanies);
}

// --------------------------------------------------
// COMMON VALUES
// --------------------------------------------------

function findCommon(guessValues, answerValues) {
  const answerMap = new Map(
    answerValues.map(value => [
      value.toLowerCase().trim(),
      value
    ])
  );

  const matches = [];

  guessValues.forEach(value => {
    const key = value.toLowerCase().trim();

    if (answerMap.has(key)) {
      matches.push(answerMap.get(key));
    }
  });

  return [...new Set(matches)];
}

// --------------------------------------------------
// NUMERIC COMPARISONS
// --------------------------------------------------

function compareYear(guessYear, answerYear) {
  if (guessYear === null || answerYear === null) {
    return {
      status: "no-match",
      value: guessYear ?? "—",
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

function compareRuntime(guessRuntime, answerRuntime) {
  if (guessRuntime === null || answerRuntime === null) {
    return {
      status: "no-match",
      value: guessRuntime ?? "—",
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

function getDirection(guessValue, answerValue) {
  if (guessValue === answerValue) return "EXACT MATCH";

  if (answerValue > guessValue) return "↑";

  return "↓";
}

// --------------------------------------------------
// MATCHING CATEGORIES
// --------------------------------------------------

function compareCategory(guessValues, answerValues) {
  const common = findCommon(guessValues, answerValues);

  return {
    status: common.length ? "correct" : "no-match",
    value: common.length ? common.join(", ") : "—",
    subtitle: common.length
      ? "COMMON VALUE"
      : "NO COMMON VALUE"
  };
}

// --------------------------------------------------
// CREATE COMPARISON RESULTS
// --------------------------------------------------

function compareFilms(guess, target) {
  return {
    year: compareYear(
      getYear(guess),
      getYear(target)
    ),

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
      getActors(target)
    ),

    production: compareCategory(
      getProductionCompanies(guess),
      getProductionCompanies(target)
    )
  };
}

// --------------------------------------------------
// RENDER CELL
// --------------------------------------------------

function createCell(result, extraClass = "") {
  const td = document.createElement("td");

  td.className = `${result.status} ${extraClass}`.trim();

  const value = document.createElement("span");
  value.className = "cell-value";
  value.textContent = result.value;

  const subtitle = document.createElement("span");
  subtitle.className = "cell-subtitle";
  subtitle.textContent = result.subtitle || "";

  td.appendChild(value);

  if (result.subtitle) {
    td.appendChild(subtitle);
  }

  return td;
}

// --------------------------------------------------
// ADD GUESS TO TABLE
// --------------------------------------------------

function addGuess(film) {
  const comparison = compareFilms(film, answer);

  const row = document.createElement("tr");

  // FILM
  const filmCell = document.createElement("td");
  filmCell.className = "film-cell";
  filmCell.textContent = getTitle(film);
  row.appendChild(filmCell);

  // YEAR
  row.appendChild(createCell(comparison.year));

  // GENRE
  row.appendChild(createCell(comparison.genre));

  // DIRECTOR
  row.appendChild(createCell(comparison.director));

  // WRITER
  row.appendChild(createCell(comparison.writer));

  // RUNTIME
  row.appendChild(createCell(comparison.runtime));

  // COMMON ACTOR
  row.appendChild(createCell(comparison.actor));

  // PRODUCTION COMPANY
  row.appendChild(createCell(comparison.production));

  // Newest guesses appear first.
  resultsBody.prepend(row);

  guesses.push(film.id);

  guessCount.textContent = guesses.length;
}

// --------------------------------------------------
// SEARCH / AUTOCOMPLETE
// --------------------------------------------------

searchInput.addEventListener("input", () => {
  const query = searchInput.value.trim().toLowerCase();

  selectedFilm = null;
  suggestionsBox.innerHTML = "";

  if (query.length < 2 || gameOver) {
    suggestionsBox.classList.remove("active");
    return;
  }

  const results = films
    .filter(film => {
      const alreadyGuessed = guesses.some(
        id => String(id) === String(film.id)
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

      // Prefer titles starting with the search term.
      const startsA = titleA.startsWith(query) ? 0 : 1;
      const startsB = titleB.startsWith(query) ? 0 : 1;

      return startsA - startsB ||
        titleA.localeCompare(titleB);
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

      item.appendChild(title);
      item.appendChild(year);

      item.addEventListener("click", () => {
        submitGuess(film);
      });

      suggestionsBox.appendChild(item);
    });
  }

  suggestionsBox.classList.add("active");
});

// --------------------------------------------------
// KEYBOARD SUPPORT
// --------------------------------------------------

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

// Close suggestions when clicking outside.
document.addEventListener("click", event => {
  if (!event.target.closest(".search-wrapper")) {
    suggestionsBox.classList.remove("active");
  }
});

// --------------------------------------------------
// SUBMIT GUESS
// --------------------------------------------------

function submitGuess(film) {
  if (gameOver || !film) return;

  const alreadyGuessed = guesses.some(
    id => String(id) === String(film.id)
  );

  if (alreadyGuessed) {
    showMessage("You've already guessed this film!");
    return;
  }

  addGuess(film);

  searchInput.value = "";
  suggestionsBox.innerHTML = "";
  suggestionsBox.classList.remove("active");

  showMessage("");

  // WIN CONDITION
  if (String(film.id) === String(answer.id)) {
    finishGame();
  }

  searchInput.focus();
}

// --------------------------------------------------
// WIN GAME
// --------------------------------------------------

function finishGame() {
  gameOver = true;

  searchInput.disabled = true;

  suggestionsBox.classList.remove("active");

  document.getElementById("answer-title").textContent =
    getTitle(answer);

  document.getElementById("win-description").textContent =
    `You identified the mystery film in ${guesses.length} ${
      guesses.length === 1 ? "guess" : "guesses"
    }!`;

  document.getElementById("win-section")
    .classList.remove("hidden");

  document.getElementById("win-section")
    .scrollIntoView({
      behavior: "smooth",
      block: "center"
    });
}

// --------------------------------------------------
// MESSAGES
// --------------------------------------------------

function showMessage(text) {
  message.textContent = text;
}

// --------------------------------------------------
// START
// --------------------------------------------------

initializeGame();
