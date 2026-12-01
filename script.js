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

function getRating(film) {
  return getNames(film.certification);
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
