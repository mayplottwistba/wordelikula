const FILMS_URL = "data/films.json";
const API_BASE_URL = "https://pelikunek-api.vergeljoseph-g-m.workers.dev";

const MAX_GUESSES = 8; 

const STORAGE_KEY = "wordelikula_progress_v1";

let films = [];
let puzzles = [];

let answer = null;
let currentPuzzle = null;
let guesses = [];
let gameEnded = false;
let currentPuzzleDate = "";
let activeCalendarDate = "";
let finishReason = "";
let dailyPuzzleDate = "";
let upcomingPuzzle = null;

const searchInput = document.getElementById("film-search");
const suggestions = document.getElementById("suggestions");
const resultsBody = document.getElementById("results-body");
const message = document.getElementById("message");

const searchSection = document.getElementById("search-section");
const winSection = document.getElementById("win-section");

const guessCountElement = document.getElementById("guess-count");
const puzzleDateElement = document.getElementById("puzzle-date");

const giveUpBtn = document.getElementById("giveUpBtn");

/* --------------------------------------------------
   DATA HELPERS
-------------------------------------------------- */

function getStorage() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) || {};
  } catch {
    return {};
  }
}

function saveStorage(data) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch (error) {
    console.error("Unable to save progress:", error);
  }
}

function getPuzzleKey(puzzle) {
  return String(puzzle.date);
}

function getFilmId(film) {
  return String(film.id);
}

function getNames(value) {
  if (!value) return [];

  if (typeof value === "string") {
    return value.trim() ? [value.trim()] : [];
  }

  if (!Array.isArray(value)) {
    if (typeof value === "object") {
      const name = value.name || value.title || value.company;
      return name ? [String(name).trim()] : [];
    }

    return [];
  }

  return value
    .map(item => {
      if (typeof item === "string") return item.trim();

      if (item && typeof item === "object") {
        return String(
          item.name ||
          item.title ||
          item.company ||
          ""
        ).trim();
      }

      return "";
    })
    .filter(Boolean);
}

function getGenres(film) {
  return getNames(film.genres || film.genre);
}

function getDirectors(film) {
  return getNames(film.director || film.directors);
}

function getWriters(film) {
  return getNames(film.writers || film.writer);
}

function getCast(film) {
  return getNames(film.cast || film.actors);
}

function getProduction(film) {
  return getNames(
    film.productionCompanies ||
    film.productionCompany ||
    film.production_companies
  );
}

function getYear(film) {
  if (film.year) return Number(film.year);

  if (film.releaseDate) {
    return Number(String(film.releaseDate).slice(0, 4));
  }

  if (film.release_date) {
    return Number(String(film.release_date).slice(0, 4));
  }

  return null;
}

function getRuntime(film) {
  return Number(
    film.runtimeMinutes ||
    film.runtime ||
    film.runtime_minutes ||
    0
  );
}

function normalize(value) {
  return String(value || "")
    .toLowerCase()
    .trim()
    .replace(/[^\w\s]/g, "")
    .replace(/\s+/g, " ");
}

function formatDate(dateString) {
  const date = new Date(`${dateString}T12:00:00`);

  return date.toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric"
  });
}

/* --------------------------------------------------
   PHILIPPINE DATE / TIME
   Daily puzzle changes at 12:00 AM GMT+8.
-------------------------------------------------- */

function getLocalDateString() {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(new Date());

  const values = {};

  parts.forEach(part => {
    values[part.type] = part.value;
  });

  return `${values.year}-${values.month}-${values.day}`;
}

function getNextDateString(dateString) {
  const [year, month, day] = dateString.split("-").map(Number);

  const nextDate = new Date(
    Date.UTC(year, month - 1, day + 1)
  );

  return nextDate.toISOString().slice(0, 10);
}

/* --------------------------------------------------
   LOAD DATABASE
-------------------------------------------------- */

async function fetchWordelikulaToday() {
  const response = await fetch(`${API_BASE_URL}/api/wordelikula/today`, {
    method: "GET",
    cache: "no-store",
    headers: { "Accept": "application/json" }
  });

  if (!response.ok) {
    throw new Error(`Today's puzzle API returned HTTP ${response.status}.`);
  }

  const data = await response.json();

  if (!data.success) {
    throw new Error(data.error || "Unable to retrieve today's puzzle.");
  }

  if (!data.puzzle) return null;

  // The Worker may include the next puzzle's public metadata.
  // Never expect or expose its film ID before release.
  upcomingPuzzle = data.upcoming && data.upcoming.date
    ? {
        puzzle_number: Number(data.upcoming.puzzle_number),
        date: String(data.upcoming.date)
      }
    : null;

  return {
    puzzle_number: Number(data.puzzle.puzzle_number),
    date: data.puzzle.date,
    filmId: String(data.puzzle.film_id),
    version: Number(data.puzzle.version || 1)
  };
}

async function fetchWordelikulaArchive() {
  const response = await fetch(`${API_BASE_URL}/api/wordelikula/archive`, {
    method: "GET",
    cache: "no-store",
    headers: { "Accept": "application/json" }
  });

  if (!response.ok) {
    throw new Error(`Puzzle archive API returned HTTP ${response.status}.`);
  }

  const data = await response.json();

  if (!data.success || !Array.isArray(data.puzzles)) {
    throw new Error("Invalid response from Wordelikula archive API.");
  }

  // Archive intentionally contains metadata only, never film IDs.
  return data.puzzles.map(puzzle => ({
    puzzle_number: Number(puzzle.puzzle_number),
    date: puzzle.date
  }));
}

async function fetchWordelikulaPuzzleByDate(date) {
  const response = await fetch(
    `${API_BASE_URL}/api/wordelikula/puzzle?date=${encodeURIComponent(date)}`,
    {
      method: "GET",
      cache: "no-store",
      headers: { "Accept": "application/json" }
    }
  );

  if (!response.ok) {
    if (response.status === 403) {
      throw new Error("This puzzle has not been released yet.");
    }

    if (response.status === 404) {
      throw new Error("Puzzle not found.");
    }

    throw new Error(`Puzzle API returned HTTP ${response.status}.`);
  }

  const data = await response.json();

  if (!data.success || !data.puzzle) {
    throw new Error(data.error || "Unable to retrieve this puzzle.");
  }

  return {
    puzzle_number: Number(data.puzzle.puzzle_number),
    date: data.puzzle.date,
    filmId: String(data.puzzle.film_id),
    version: Number(data.puzzle.version || 1)
  };
}

function getUpNextCard() {
  let card = document.getElementById("up-next-card");

  // Create the card if it is not already present in the HTML.
  if (!card && winSection) {
    card = document.createElement("section");
    card.id = "up-next-card";
    card.className = "up-next-card hidden";
    winSection.insertAdjacentElement("afterend", card);
  }

  return card;
}

function hideUpNextCard() {
  const card = document.getElementById("up-next-card");
  if (card) {
    card.classList.add("hidden");
    card.innerHTML = "";
  }
}

function renderUpNextCard(won) {
  const card = getUpNextCard();

  if (!card) return;

  const isTodayPuzzle =
    Boolean(currentPuzzle && dailyPuzzleDate) &&
    currentPuzzle.date === dailyPuzzleDate;

  // Only a win on the current daily puzzle unlocks the preview.
  // Archive wins, GIVE UP, and failed games must never show it.
  if (!won || !isTodayPuzzle || !upcomingPuzzle || !upcomingPuzzle.date) {
    hideUpNextCard();
    return;
  }

  card.classList.remove("hidden");
  card.innerHTML = `
    <div class="up-next-eyebrow">UP NEXT</div>
    <div class="up-next-title">PUZZLE #${upcomingPuzzle.puzzle_number}</div>
    <div class="up-next-date">${formatDate(upcomingPuzzle.date)}</div>
    <div class="up-next-unlock">
      UNLOCKS ${formatDate(upcomingPuzzle.date).toUpperCase()} AT 12:00 AM PHT
    </div>
  `;
}

async function initializeGame() {
  try {
    puzzleDateElement.textContent = "LOADING PUZZLE...";
    message.textContent = "Loading today's WORDelikula puzzle...";
    searchInput.disabled = true;

    if (giveUpBtn) giveUpBtn.disabled = true;

    const [filmsResponse, latestPuzzle, archivePuzzles] = await Promise.all([
      fetch(FILMS_URL, { cache: "no-cache" }),
      fetchWordelikulaToday(),
      fetchWordelikulaArchive()
    ]);

    if (!filmsResponse.ok) {
      throw new Error("Could not load films.json");
    }

    const filmsData = await filmsResponse.json();

    films = Array.isArray(filmsData)
      ? filmsData
      : filmsData.films || [];

    puzzles = archivePuzzles.sort((a, b) => a.date.localeCompare(b.date));

    if (!films.length) {
      throw new Error("Your film database is empty.");
    }

    if (!latestPuzzle) {
      currentPuzzle = null;
      activeCalendarDate = "";

      renderPreviousPuzzles();

      puzzleDateElement.textContent = "NO PUZZLE AVAILABLE";
      searchInput.disabled = true;

      if (giveUpBtn) giveUpBtn.disabled = true;

      searchSection.classList.remove("hidden");
      winSection.classList.add("hidden");

      message.textContent =
        "No Wordelikula puzzle has been released yet. Please check back soon.";

      renderEmptyRows();
      return;
    }

    // Use the server-returned puzzle date, not the device clock.
    activeCalendarDate = latestPuzzle.date;
    dailyPuzzleDate = latestPuzzle.date;
    hideUpNextCard();

    // Keep the latest full puzzle in memory for the current session.
    const archiveIndex = puzzles.findIndex(
      puzzle => puzzle.date === latestPuzzle.date
    );

    if (archiveIndex >= 0) {
      puzzles[archiveIndex] = {
        ...puzzles[archiveIndex],
        ...latestPuzzle
      };
    } else {
      puzzles.push(latestPuzzle);
      puzzles.sort((a, b) => a.date.localeCompare(b.date));
    }

    renderPreviousPuzzles();
    await loadPuzzle(latestPuzzle);

  } catch (error) {
    console.error("Unable to initialize Wordelikula:", error);

    puzzleDateElement.textContent = "ERROR LOADING GAME";
    message.textContent = error.message || "Unable to load the game.";

    searchInput.disabled = true;

    if (giveUpBtn) giveUpBtn.disabled = true;
  }
}

/* --------------------------------------------------
   SAVE PROGRESS
-------------------------------------------------- */

function saveCurrentProgress(
  completed = false,
  solved = false,
  reason = ""
) {
  if (!currentPuzzle) return;

  const storage = getStorage();

  storage[getPuzzleKey(currentPuzzle)] = {
    version: currentPuzzle.version || 1,
    completed,
    solved,
    reason,
    guesses: guesses.length,
    guessIds: guesses.map(getFilmId)
  };

  saveStorage(storage);
}

/* --------------------------------------------------
   LOAD PUZZLE
-------------------------------------------------- */

async function loadPuzzle(puzzle) {
  if (!puzzle) return;

  hideUpNextCard();

  try {
    // Archive entries contain only puzzle number and date.
    // Retrieve the film ID from the Worker only when that puzzle is selected.
    if (!puzzle.filmId && !puzzle.film_id) {
      message.textContent = "Loading selected puzzle...";
      searchInput.disabled = true;

      if (giveUpBtn) giveUpBtn.disabled = true;

      puzzle = await fetchWordelikulaPuzzleByDate(puzzle.date);

    } else if (puzzle.film_id && !puzzle.filmId) {
      puzzle = {
        ...puzzle,
        filmId: String(puzzle.film_id)
      };
    }

    currentPuzzle = {
      ...puzzle,
      filmId: String(puzzle.filmId),
      version: Number(puzzle.version || 1)
    };

    currentPuzzleDate = currentPuzzle.date;

    answer = films.find(
      film => getFilmId(film) === String(currentPuzzle.filmId)
    );

    if (!answer) {
      puzzleDateElement.textContent = "PUZZLE FILM NOT FOUND";

      message.textContent =
        `No film found with ID ${currentPuzzle.filmId}. Check films.json.`;

      searchInput.disabled = true;

      if (giveUpBtn) giveUpBtn.disabled = true;

      return;
    }

    guesses = [];
    gameEnded = false;
    finishReason = "";

    resultsBody.innerHTML = "";
    guessCountElement.textContent = "0";

    puzzleDateElement.textContent =
      `PUZZLE #${currentPuzzle.puzzle_number} · ${currentPuzzle.date}`;

    searchSection.classList.remove("hidden");
    winSection.classList.add("hidden");

    searchInput.disabled = false;
    searchInput.value = "";

    if (giveUpBtn) giveUpBtn.disabled = false;

    message.textContent = "";

    suggestions.innerHTML = "";
    suggestions.classList.remove("active");

    renderEmptyRows();
    restoreProgress(currentPuzzle);
    renderPreviousPuzzles();

  } catch (error) {
    console.error("Unable to load selected puzzle:", error);

    puzzleDateElement.textContent = "ERROR LOADING PUZZLE";
    message.textContent = error.message || "Unable to load this puzzle.";

    searchInput.disabled = true;

    if (giveUpBtn) giveUpBtn.disabled = true;
  }
}

/* --------------------------------------------------
   RESTORE SAVED PROGRESS
-------------------------------------------------- */

function restoreProgress(puzzle) {
  const storage = getStorage();
  const key = getPuzzleKey(puzzle);

  const progress = storage[key];

  if (!progress) return;

  // Old saved records without a version are treated as version 1.
  const currentVersion = puzzle.version || 1;
  const savedVersion = progress.version || 1;

  // Reset progress if the puzzle version changed.
  if (savedVersion !== currentVersion) {
    delete storage[key];
    saveStorage(storage);

    guesses = [];
    gameEnded = false;
    finishReason = "";

    resultsBody.innerHTML = "";
    guessCountElement.textContent = "0";

    searchInput.disabled = false;
    searchInput.value = "";

    if (giveUpBtn) giveUpBtn.disabled = false;

    searchSection.classList.remove("hidden");
    winSection.classList.add("hidden");

    suggestions.innerHTML = "";
    suggestions.classList.remove("active");

    message.textContent = "";

    renderEmptyRows();
    renderPreviousPuzzles();

    return;
  }

  const savedGuessIds = Array.isArray(progress.guessIds)
    ? progress.guessIds
    : [];

  savedGuessIds.forEach(id => {
    const savedFilm = films.find(
      film => getFilmId(film) === String(id)
    );

    if (!savedFilm || guesses.length >= MAX_GUESSES) return;

    guesses.push(savedFilm);

    renderGuess(savedFilm);
  });

  guessCountElement.textContent = guesses.length;

  // Restore a completed puzzle, including one ended by GIVE UP.
  if (progress.completed) {
    finishReason = progress.reason || "";

    // Repair inconsistent records where a correct answer was not saved as solved.
    if (guesses.length > 0) {
      const lastGuess = guesses[guesses.length - 1];

      const actuallyWon =
        getFilmId(lastGuess) === getFilmId(answer);

      if (actuallyWon && !progress.solved) {
        saveCurrentProgress(true, true, "");
        showFinishedScreen(true, "");
        return;
      }

      if (progress.solved && !actuallyWon) {
        saveCurrentProgress(false, false, "");
        finishReason = "";
        return;
      }
    }

    showFinishedScreen(Boolean(progress.solved), finishReason);
    return;
  }

  // Repair incomplete records if the final saved guess is correct.
  if (guesses.length > 0) {
    const lastGuess = guesses[guesses.length - 1];

    if (getFilmId(lastGuess) === getFilmId(answer)) {
      finishGame(true);
      return;
    }
  }

  // Finish the game if all guesses were already used.
  if (guesses.length >= MAX_GUESSES) {
    finishGame(false);
  }
}

/* --------------------------------------------------
   EMPTY GRID
-------------------------------------------------- */

function renderEmptyRows() {
  resultsBody.innerHTML = "";

  for (let i = 0; i < MAX_GUESSES; i++) {
    const row = document.createElement("tr");

    for (let j = 0; j < 8; j++) {
      const cell = document.createElement("td");

      cell.innerHTML = "&nbsp;";

      row.appendChild(cell);
    }

    resultsBody.appendChild(row);
  }
}

/* --------------------------------------------------
   AUTOCOMPLETE
-------------------------------------------------- */

searchInput.addEventListener("input", () => {
  if (gameEnded) return;

  const query = normalize(searchInput.value);

  suggestions.innerHTML = "";

  if (query.length < 1) {
    suggestions.classList.remove("active");
    return;
  }

  const matchingFilms = films
    .filter(film => {
      const title = normalize(film.title);
      const original = normalize(film.originalTitle);
      const philippine = normalize(film.philippineTitle);

      return (
        title.includes(query) ||
        original.includes(query) ||
        philippine.includes(query)
      );
    })

    // Keep already-guessed films visible.
    // Exact title matches appear first.
    .sort((a, b) => {
      const aTitle = normalize(a.title);
      const bTitle = normalize(b.title);
      const aOriginal = normalize(a.originalTitle);
      const bOriginal = normalize(b.originalTitle);

      const aExact = aTitle === query || aOriginal === query;
      const bExact = bTitle === query || bOriginal === query;

      if (aExact && !bExact) return -1;
      if (!aExact && bExact) return 1;

      const aStarts =
        aTitle.startsWith(query) ||
        aOriginal.startsWith(query);

      const bStarts =
        bTitle.startsWith(query) ||
        bOriginal.startsWith(query);

      if (aStarts && !bStarts) return -1;
      if (!aStarts && bStarts) return 1;

      return aTitle.localeCompare(bTitle);
    })
    .slice(0, 12);

  if (!matchingFilms.length) {
    const empty = document.createElement("div");

    empty.className = "suggestion-item";
    empty.textContent = "No films found.";

    suggestions.appendChild(empty);

    suggestions.classList.add("active");

    return;
  }

  matchingFilms.forEach(film => {
    const button = document.createElement("button");

    button.type = "button";
    button.className = "suggestion-item";

    const title = document.createElement("span");

    title.className = "suggestion-title";
    title.textContent = film.originalTitle || film.title || "Untitled";

    const year = document.createElement("span");

    year.className = "suggestion-year";
    year.textContent = getYear(film) || "Year unavailable";

    button.appendChild(title);
    button.appendChild(year);

    button.addEventListener("click", () => {
      selectGuess(film);
    });

    suggestions.appendChild(button);
  });

  suggestions.classList.add("active");
});

document.addEventListener("click", event => {
  if (!event.target.closest(".search-wrapper")) {
    suggestions.classList.remove("active");
  }
});

searchInput.addEventListener("keydown", event => {
  if (event.key === "Escape") {
    suggestions.classList.remove("active");
  }
});

/* --------------------------------------------------
   COMPARISON HELPERS
-------------------------------------------------- */

function intersectValues(guessValues, answerValues) {
  const answerSet = new Set(
    answerValues.map(normalize)
  );

  return guessValues.filter(value =>
    answerSet.has(normalize(value))
  );
}

function compareList(guessValues, answerValues) {
  const common = intersectValues(
    guessValues,
    answerValues
  );

  if (common.length) {
    return {
      status: "exact",
      value: common.join(", "),
      subtitle: "COMMON VALUE"
    };
  }

  return {
    status: "no-match",
    value: guessValues.length
      ? guessValues.join(", ")
      : "NONE",
    subtitle: "NO COMMON VALUE"
  };
}

/* --------------------------------------------------
   YEAR COMPARISON
-------------------------------------------------- */

function compareYear(guessFilm, answerFilm) {
  const guessYear = getYear(guessFilm);
  const answerYear = getYear(answerFilm);

  if (!guessYear || !answerYear) {
    return {
      status: "no-match",
      value: guessYear || "NONE",
      subtitle: "NO MATCH"
    };
  }

  if (guessYear === answerYear) {
    return {
      status: "exact",
      value: guessYear,
      subtitle: "EXACT MATCH"
    };
  }

  const difference = Math.abs(guessYear - answerYear);

  if (difference <= 3) {
    return {
      status: "near",
      value: guessYear,
      subtitle: guessYear < answerYear ? "↑" : "↓"
    };
  }

  return {
    status: "no-match",
    value: guessYear,
    subtitle: guessYear < answerYear ? "↑" : "↓"
  };
}

/* --------------------------------------------------
   RUNTIME COMPARISON
-------------------------------------------------- */

function compareRuntime(guessFilm, answerFilm) {
  const guessRuntime = getRuntime(guessFilm);
  const answerRuntime = getRuntime(answerFilm);

  if (!guessRuntime || !answerRuntime) {
    return {
      status: "no-match",
      value: guessRuntime ? `${guessRuntime} min` : "NONE",
      subtitle: "NO MATCH"
    };
  }

  const difference = Math.abs(guessRuntime - answerRuntime);

  if (difference === 0) {
    return {
      status: "exact",
      value: `${guessRuntime} min`,
      subtitle: "EXACT MATCH"
    };
  }

  if (difference <= 10) {
    return {
      status: "close",
      value: `${guessRuntime} min`,
      subtitle: guessRuntime < answerRuntime ? "↑" : "↓"
    };
  }

  if (difference <= 20) {
    return {
      status: "near",
      value: `${guessRuntime} min`,
      subtitle: guessRuntime < answerRuntime ? "↑" : "↓"
    };
  }

  return {
    status: "no-match",
    value: `${guessRuntime} min`,
    subtitle: guessRuntime < answerRuntime ? "↑" : "↓"
  };
}

/* --------------------------------------------------
   COMMON ACTOR COMPARISON
-------------------------------------------------- */

function compareActors(guessFilm, answerFilm) {
  const guessCast = getCast(guessFilm);
  const answerCast = getCast(answerFilm);

  const commonActors = intersectValues(
    guessCast,
    answerCast
  );

  const allCastMatch =
    guessCast.length > 0 &&
    answerCast.length > 0 &&
    guessCast.length === answerCast.length &&
    commonActors.length === answerCast.length;

  if (allCastMatch) {
    return {
      status: "exact",
      value: "EVERYONE",
      subtitle: "ALL CAST MEMBERS MATCH"
    };
  }

  if (commonActors.length > 0) {
    return {
      status: "exact",
      value: commonActors.join(", "),
      subtitle: "COMMON ACTORS"
    };
  }

  return {
    status: "no-match",
    value: "-",
    subtitle: "NO COMMON ACTOR"
  };
}

/* --------------------------------------------------
   CREATE TABLE CELLS
-------------------------------------------------- */

function createCell(value, status, subtitle = "") {
  const cell = document.createElement("td");

  cell.className = status;

  const valueElement = document.createElement("span");

  valueElement.className = "cell-value";
  valueElement.textContent = value;

  cell.appendChild(valueElement);

  if (subtitle) {
    const subtitleElement = document.createElement("span");

    subtitleElement.className = "cell-subtitle";
    subtitleElement.textContent = subtitle;

    cell.appendChild(subtitleElement);
  }

  return cell;
}

/* --------------------------------------------------
   RENDER GUESS
-------------------------------------------------- */

function renderGuess(guessFilm) {
  const row = resultsBody.children[guesses.length - 1];

  if (!row) return;

  row.innerHTML = "";

  const year = compareYear(guessFilm, answer);

  const genre = compareList(
    getGenres(guessFilm),
    getGenres(answer)
  );

  const director = compareList(
    getDirectors(guessFilm),
    getDirectors(answer)
  );

  const writer = compareList(
    getWriters(guessFilm),
    getWriters(answer)
  );

  const runtime = compareRuntime(
    guessFilm,
    answer
  );

  const actors = compareActors(
    guessFilm,
    answer
  );

  const production = compareList(
    getProduction(guessFilm),
    getProduction(answer)
  );

  row.appendChild(
    createCell(
      guessFilm.originalTitle || guessFilm.title || "Untitled",
      getFilmId(guessFilm) === getFilmId(answer) ? "exact" : "no-match"
    )
  );

  row.appendChild(
    createCell(year.value, year.status, year.subtitle)
  );

  row.appendChild(
    createCell(genre.value, genre.status, genre.subtitle)
  );

  row.appendChild(
    createCell(director.value, director.status, director.subtitle)
  );

  row.appendChild(
    createCell(writer.value, writer.status, writer.subtitle)
  );

  row.appendChild(
    createCell(runtime.value, runtime.status, runtime.subtitle)
  );

  row.appendChild(
    createCell(actors.value, actors.status, actors.subtitle)
  );

  row.appendChild(
    createCell(production.value, production.status, production.subtitle)
  );
}

/* --------------------------------------------------
   SELECT GUESS
-------------------------------------------------- */

function selectGuess(film) {
  if (gameEnded || !currentPuzzle || !answer) return;

  if (guesses.length >= MAX_GUESSES) return;

  const alreadyGuessed = guesses.some(
    guess => getFilmId(guess) === getFilmId(film)
  );

  if (alreadyGuessed) {
    message.textContent = "You already guessed this film.";
    return;
  }

  guesses.push(film);

  guessCountElement.textContent = guesses.length;

  renderGuess(film);

  saveCurrentProgress(false, false);

  searchInput.value = "";

  suggestions.innerHTML = "";
  suggestions.classList.remove("active");

  message.textContent = "";

  const correct =
    getFilmId(film) === getFilmId(answer);

  if (correct) {
    finishGame(true);
    return;
  }

  if (guesses.length >= MAX_GUESSES) {
    finishGame(false);
  }
}

/* --------------------------------------------------
   GIVE UP BUTTON
-------------------------------------------------- */

if (giveUpBtn) {
  giveUpBtn.addEventListener("click", () => {
    if (gameEnded || !currentPuzzle || !answer) return;

    finishGame(false, "give-up");
  });
}

/* --------------------------------------------------
   FINISH GAME
-------------------------------------------------- */

function showFinishedScreen(won, reason = "") {
  gameEnded = true;
  finishReason = reason;

  searchInput.disabled = true;

  if (giveUpBtn) giveUpBtn.disabled = true;

  suggestions.classList.remove("active");

  searchSection.classList.add("hidden");
  winSection.classList.remove("hidden");

  document.getElementById("end-heading").textContent =
    won ? "YOU GOT IT!" : "GAME OVER!";

  const answerTitle =
    answer.originalTitle || answer.title || "Unknown Film";

  const answerYear = getYear(answer);

  document.getElementById("answer-title").textContent =
    answerYear ? `${answerTitle} (${answerYear})` : answerTitle;

  let description = "";

  if (won) {
    description =
      `You identified the mystery film in ${guesses.length} ${guesses.length === 1 ? "guess" : "guesses"}!`;
  } else if (reason === "give-up") {
    description =
      "You gave up on this puzzle. Better luck next time!";
  } else {
    description =
      `You used all ${MAX_GUESSES} guesses. Better luck next time!`;
  }

  document.getElementById("end-description").textContent = description;

  renderUpNextCard(won);
}

function finishGame(won, reason = "") {
  if (gameEnded) return;

  gameEnded = true;
  finishReason = reason;

  saveCurrentProgress(true, won, reason);

  showFinishedScreen(won, reason);

  renderPreviousPuzzles();
}

/* =========================================
   WORDelikula SHARE RESULTS
========================================= */

const shareBtn = document.getElementById("shareBtn");

const shareColors = {
  exact: "🟩",
  close: "🟨",
  near: "🟧",
  "no-match": "⬛"
};


/* =========================================
   WORDelikula SHARE RESULTS
========================================= */

function generateShareResult() {
  if (!currentPuzzle || !answer) return "";

  const date = formatDate(currentPuzzle.date);

  const rows = Array.from(resultsBody.children)
    .slice(0, guesses.length);

  const shareColors = {
    exact: "🟩",
    close: "🟨",
    near: "🟧",
    "no-match": "⬛"
  };

  const pattern = rows.map(row => {
    return Array.from(row.children)
      .slice(1, 8)
      .map(cell => {
        const status = Object.keys(shareColors).find(
          color => cell.classList.contains(color)
        );

        return shareColors[status] || "⬛";
      })
      .join("");
  }).join("\n");

  const won = guesses.length > 0 &&
    getFilmId(guesses[guesses.length - 1]) === getFilmId(answer);

  let resultMessage = "Better luck next time!";

  if (won) {
    resultMessage = "I got it! 🎉";
  } else if (finishReason === "give-up") {
    resultMessage = "I gave up! 🏳️";
  }

  return [
    `PelikuLARO | WORDelikula - ${date}`,
    "",
    pattern,
    "",
    `Guesses: ${guesses.length}/${MAX_GUESSES}`,
    resultMessage,
    "",
    "https://mayplottwistba.github.io/wordelikula/"
  ].join("\n");
}

/* CREATE SHARE MODAL */

function createShareModal() {
  let overlay = document.getElementById("shareModalOverlay");

  if (overlay) return overlay;

  overlay = document.createElement("div");
  overlay.id = "shareModalOverlay";

  overlay.style.cssText = `
    position: fixed;
    inset: 0;
    z-index: 99999;
    display: none;
    align-items: center;
    justify-content: center;
    padding: 20px;
    background: rgba(0,0,0,.8);
  `;

  overlay.innerHTML = `
    <div style="
      position: relative;
      width: 100%;
      max-width: 480px;
      padding: 28px;
      background: #171717;
      color: #ffffff;
      border: 1px solid #444;
      border-radius: 14px;
      font-family: Arial, sans-serif;
      box-sizing: border-box;
    ">

      <button id="closeShareModal" type="button" style="
        position: absolute;
        top: 12px;
        right: 16px;
        border: 0;
        background: transparent;
        color: white;
        font-size: 28px;
        cursor: pointer;
      ">×</button>

      <div style="
        color: #20cdb7;
        font-size: 11px;
        font-weight: bold;
        letter-spacing: 3px;
        margin-bottom: 8px;
      ">WORDelikula</div>

      <h2 style="
        margin: 0 0 8px;
        font-size: 24px;
      ">Share Results</h2>

      <p style="
        color: #aaa;
        font-size: 13px;
        margin: 0 0 18px;
      ">Copy your results and challenge your friends!</p>

      <textarea
        id="shareResultText"
        readonly
        style="
          width: 100%;
          min-height: 180px;
          resize: vertical;
          box-sizing: border-box;
          padding: 14px;
          background: #080808;
          color: white;
          border: 1px solid #444;
          border-radius: 8px;
          font-family: monospace;
          font-size: 13px;
          line-height: 1.6;
        "
      ></textarea>

      <button id="copyShareResult" type="button" style="
        width: 100%;
        margin-top: 14px;
        padding: 13px;
        border: 0;
        border-radius: 7px;
        background: #20cdb7;
        color: #080808;
        font-size: 13px;
        font-weight: bold;
        letter-spacing: 1px;
        cursor: pointer;
      ">COPY RESULTS</button>

      <p id="shareModalStatus" style="
        margin: 12px 0 0;
        color: #aaa;
        font-size: 12px;
        text-align: center;
      ">Ready to copy!</p>

    </div>
  `;

  document.body.appendChild(overlay);

  overlay.addEventListener("click", event => {
    if (event.target === overlay) {
      closeShareModal();
    }
  });

  document.getElementById("closeShareModal")
    .addEventListener("click", closeShareModal);

  document.getElementById("copyShareResult")
    .addEventListener("click", copyShareResult);

  return overlay;
}

/* OPEN SHARE MODAL */

function openShareModal() {
  if (!currentPuzzle || !answer || !gameEnded) {
    console.warn("Share is available after the game ends.");
    return;
  }

  const overlay = createShareModal();

  const textarea = document.getElementById("shareResultText");
  const status = document.getElementById("shareModalStatus");

  textarea.value = generateShareResult();
  status.textContent = "Ready to copy!";

  overlay.style.display = "flex";

  document.body.style.overflow = "hidden";
}

/* CLOSE SHARE MODAL */

function closeShareModal() {
  const overlay = document.getElementById("shareModalOverlay");

  if (overlay) {
    overlay.style.display = "none";
  }

  document.body.style.overflow = "";
}

/* COPY RESULTS */

async function copyShareResult() {
  const textarea = document.getElementById("shareResultText");
  const status = document.getElementById("shareModalStatus");

  if (!textarea || !status) return;

  const text = textarea.value;

  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
    } else {
      textarea.focus();
      textarea.select();

      const copied = document.execCommand("copy");

      if (!copied) {
        throw new Error("Copy command failed.");
      }
    }

    status.textContent = "COPIED SUCCESSFULLY!";

  } catch (error) {
    console.error("Copy failed:", error);

    textarea.focus();
    textarea.select();

    status.textContent = "Select the text above and copy it manually.";
  }
}

/* CONNECT SHARE BUTTON */

const shareBtn = document.getElementById("shareBtn");

if (shareBtn) {
  shareBtn.addEventListener("click", openShareModal);
} else {
  console.error('WORDelikula: #shareBtn was not found.');
}

/* CLOSE MODAL WITH ESCAPE */

document.addEventListener("keydown", event => {
  if (
    event.key === "Escape" &&
    document.getElementById("shareModalOverlay")?.style.display === "flex"
  ) {
    closeShareModal();
  }
});

/* CREATE MODAL */

function createShareModal() {
  if (document.getElementById("shareModalOverlay")) return;

  const overlay = document.createElement("div");

  overlay.id = "shareModalOverlay";
  overlay.className = "share-modal-overlay";

  overlay.innerHTML = `
    <div class="share-modal">

      <div class="share-modal-eyebrow">
        SHOW OFF YOUR RESULTS
      </div>

      <h2 class="share-modal-title">
        Share Results
      </h2>

      <p class="share-modal-description">
        Copy your results and challenge your friends!
      </p>

      <button
        type="button"
        class="share-modal-close"
        id="closeShareModal"
        aria-label="Close"
      >
        ×
      </button>

      <div class="share-result-wrapper">

        <textarea
          class="share-result-text"
          id="shareResultText"
          readonly
          spellcheck="false"
        ></textarea>

        <button
          type="button"
          class="share-copy-btn"
          id="copyShareResult"
          aria-label="Copy results"
          title="Copy results"
        >
          <svg
            width="23"
            height="23"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <rect x="8" y="8" width="13" height="13" rx="2"/>
            <path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/>
          </svg>
        </button>

      </div>

      <div class="share-modal-footer" id="shareModalStatus">
        Ready to copy!
      </div>

    </div>
  `;

  document.body.appendChild(overlay);

  document.getElementById("closeShareModal")
    .addEventListener("click", closeShareModal);

  overlay.addEventListener("click", event => {
    if (event.target === overlay) {
      closeShareModal();
    }
  });

  document.getElementById("copyShareResult")
    .addEventListener("click", copyShareResult);

  document.addEventListener("keydown", event => {
    if (event.key === "Escape") {
      closeShareModal();
    }
  });
}

/* OPEN MODAL */

function openShareModal() {
  if (!currentPuzzle || !answer || !gameEnded) return;

  createShareModal();

  const overlay = document.getElementById("shareModalOverlay");

  const textarea = document.getElementById("shareResultText");

  const status = document.getElementById("shareModalStatus");

  const copyButton = document.getElementById("copyShareResult");

  textarea.value = generateShareResult();

  status.textContent = "Ready to copy!";

  copyButton.classList.remove("copied");

  overlay.classList.add("active");
}

/* CLOSE MODAL */

function closeShareModal() {
  const overlay = document.getElementById("shareModalOverlay");

  if (overlay) {
    overlay.classList.remove("active");
  }
}

/* COPY RESULTS */

async function copyShareResult() {
  const textarea = document.getElementById("shareResultText");

  const status = document.getElementById("shareModalStatus");

  const copyButton = document.getElementById("copyShareResult");

  const text = textarea.value;

  try {
    await navigator.clipboard.writeText(text);
  } catch {
    textarea.focus();
    textarea.select();

    const copied = document.execCommand("copy");

    if (!copied) {
      status.textContent = "Unable to copy. Please select the text manually.";
      return;
    }
  }

  status.textContent = "Copied successfully!";

  copyButton.classList.add("copied");

  copyButton.innerHTML = "✓";

  setTimeout(() => {
    copyButton.innerHTML = `
      <svg
        width="23"
        height="23"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
      >
        <rect x="8" y="8" width="13" height="13" rx="2"/>
        <path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/>
      </svg>
    `;
  }, 1800);
}

/* SHARE BUTTON */

shareBtn.addEventListener("click", openShareModal);

/* --------------------------------------------------
   PREVIOUS PUZZLES DRAWER
-------------------------------------------------- */

const drawer = document.getElementById("previousPuzzlesDrawer");
const overlay = document.getElementById("drawerOverlay");

document.getElementById("previousPuzzlesBtn").addEventListener(
  "click",
  () => {
    renderPreviousPuzzles();

    drawer.classList.add("active");
    overlay.classList.add("active");
  }
);

document.getElementById("closeDrawerBtn").addEventListener(
  "click",
  closeDrawer
);

overlay.addEventListener("click", closeDrawer);

function closeDrawer() {
  drawer.classList.remove("active");
  overlay.classList.remove("active");
}

/* --------------------------------------------------
   RENDER PREVIOUS PUZZLES
-------------------------------------------------- */

function renderPreviousPuzzles() {
  const list = document.getElementById("previousPuzzleList");
  const storage = getStorage();

  const visiblePuzzles = [...puzzles].sort(
    (a, b) => b.date.localeCompare(a.date)
  );

  const solved = puzzles.filter(puzzle => {
    const progress = storage[getPuzzleKey(puzzle)];

    return (
      progress?.completed &&
      progress?.solved &&
      Array.isArray(progress.guessIds) &&
      progress.guessIds.length > 0
    );
  }).length;

  document.getElementById("totalPuzzles").textContent = puzzles.length;
  document.getElementById("solvedPuzzles").textContent = solved;

  list.innerHTML = "";

  visiblePuzzles.forEach(puzzle => {
    const progress = storage[getPuzzleKey(puzzle)];

    const isSolved =
      progress?.completed &&
      progress?.solved &&
      Array.isArray(progress.guessIds) &&
      progress.guessIds.length > 0;

    const isCompleted =
      progress?.completed;

    const isSelected = currentPuzzle?.date === puzzle.date;

    const button = document.createElement("button");

    button.type = "button";
    button.className = "previous-puzzle-item";

    if (isSelected) button.classList.add("selected");

    const info = document.createElement("div");

    info.className = "puzzle-info";

    const title = document.createElement("strong");

    title.textContent = `Puzzle #${puzzle.puzzle_number}`;

    const date = document.createElement("span");

    date.textContent = formatDate(puzzle.date);

    info.appendChild(title);
    info.appendChild(date);

    const status = document.createElement("span");

    status.className = "puzzle-status";

    if (isSolved) {
      status.textContent = "SOLVED · VIEW";

    } else if (isCompleted) {
      status.textContent = "FAILED · VIEW";
      status.classList.add("not-solved");

    } else if (progress?.guessIds?.length) {
      status.textContent = "IN PROGRESS";
      status.classList.add("not-solved");

    } else {
      status.textContent = "PLAY";
      status.classList.add("not-solved");
    }

    button.appendChild(info);
    button.appendChild(status);

    button.addEventListener("click", async () => {
      closeDrawer();

      await loadPuzzle(puzzle);

      window.scrollTo({
        top: 0,
        behavior: "smooth"
      });
    });

    list.appendChild(button);
  });

  if (!visiblePuzzles.length) {
    list.innerHTML =
      '<p class="archive-empty">No previous puzzles yet.</p>';
  }
}

/* --------------------------------------------------
   START GAME / SERVER-SYNCHRONIZED DAILY REFRESH
-------------------------------------------------- */

initializeGame();

// Ask the Worker for the latest released puzzle periodically.
// The device date is not used to decide which puzzle is available.

async function checkForNewDailyPuzzle() {
  try {
    const latestPuzzle = await fetchWordelikulaToday();

    if (!latestPuzzle) return;

    // Keep the server's upcoming metadata fresh even when today's date is unchanged.
    dailyPuzzleDate = latestPuzzle.date;

    if (latestPuzzle.date !== activeCalendarDate) {
      activeCalendarDate = latestPuzzle.date;
      hideUpNextCard();

      const archiveIndex = puzzles.findIndex(
        puzzle => puzzle.date === latestPuzzle.date
      );

      if (archiveIndex >= 0) {
        puzzles[archiveIndex] = {
          ...puzzles[archiveIndex],
          ...latestPuzzle
        };

      } else {
        puzzles.push({
          puzzle_number: latestPuzzle.puzzle_number,
          date: latestPuzzle.date
        });

        puzzles.sort((a, b) => a.date.localeCompare(b.date));
      }

      await loadPuzzle(latestPuzzle);

      renderPreviousPuzzles();
    } else if (
      gameEnded &&
      finishReason !== "give-up" &&
      currentPuzzle &&
      currentPuzzle.date === dailyPuzzleDate
    ) {
      const lastGuess = guesses[guesses.length - 1];
      const won = Boolean(lastGuess && answer &&
        getFilmId(lastGuess) === getFilmId(answer));
      renderUpNextCard(won);
    }

  } catch (error) {
    console.error(
      "Unable to check for a new Wordelikula puzzle:",
      error
    );
  }
}

setInterval(checkForNewDailyPuzzle, 30000);

document.addEventListener("visibilitychange", () => {
  if (!document.hidden) {
    checkForNewDailyPuzzle();
  }
});
