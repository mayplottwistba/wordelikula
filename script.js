
"use strict";

// ==========================================
// CONFIGURATION
// ==========================================

const FILMS_URL = "./data/films.json";
const PUZZLES_URL = "./data/puzzles.json";

const MAX_GUESSES = 8;

// ==========================================
// GAME DATA
// ==========================================

let films = [];
let puzzles = [];
let answer = null;
let guesses = [];
let gameOver = false;
let currentPuzzle = null;

// ==========================================
// ELEMENTS
// ==========================================

const searchInput = document.getElementById("film-search");
const suggestionsBox = document.getElementById("suggestions");
const resultsBody = document.getElementById("results-body");
const guessCount = document.getElementById("guess-count");
const message = document.getElementById("message");
const winSection = document.getElementById("win-section");

const archiveToggle = document.getElementById("archive-toggle");
const archivePanel = document.getElementById("archive-panel");
const archiveList = document.getElementById("archive-list");
const archiveClose = document.getElementById("archive-close");

// ==========================================
// INITIALIZE
// ==========================================

async function initializeGame() {
    try {
        showMessage("Loading puzzle...");

        const [filmsResponse, puzzlesResponse] = await Promise.all([
            fetch(FILMS_URL),
            fetch(PUZZLES_URL)
        ]);

        if (!filmsResponse.ok) {
            throw new Error(`Cannot load films.json (${filmsResponse.status})`);
        }

        if (!puzzlesResponse.ok) {
            throw new Error(`Cannot load puzzles.json (${puzzlesResponse.status})`);
        }

        const filmsData = await filmsResponse.json();
        const puzzlesData = await puzzlesResponse.json();

        // SUPPORT DIFFERENT FILMS JSON STRUCTURES
        if (Array.isArray(filmsData)) {
            films = filmsData;
        } else if (Array.isArray(filmsData.films)) {
            films = filmsData.films;
        } else if (Array.isArray(filmsData.results)) {
            films = filmsData.results;
        } else {
            films = [filmsData];
        }

        // SUPPORT DIFFERENT PUZZLES JSON STRUCTURES
        if (Array.isArray(puzzlesData)) {
            puzzles = puzzlesData;
        } else if (Array.isArray(puzzlesData.puzzles)) {
            puzzles = puzzlesData.puzzles;
        } else {
            puzzles = [];
        }

        films = films.filter(film =>
            film &&
            film.id !== undefined &&
            film.id !== null
        );

        if (!films.length) {
            throw new Error("No films found in films.json.");
        }

        if (!puzzles.length) {
            throw new Error("No puzzles found in puzzles.json.");
        }

        console.log("Films loaded:", films.length);
        console.log("Puzzles loaded:", puzzles.length);

        buildArchive();

        // LOAD TODAY'S PUZZLE
        const today = getLocalDate();

        const dailyPuzzle = puzzles.find(
            puzzle => puzzle.date === today
        );

        if (!dailyPuzzle) {
            document.getElementById("puzzle-date").textContent =
                "NO PUZZLE AVAILABLE";

            showMessage("No puzzle available for today yet.");
            searchInput.disabled = true;
            return;
        }

        await loadPuzzle(dailyPuzzle);

    } catch (error) {
        console.error("GAME ERROR:", error);
        showMessage(`Error loading game: ${error.message}`);
        searchInput.disabled = true;
    }
}

// ==========================================
// LOCAL DATE
// ==========================================

function getLocalDate() {
    const now = new Date();

    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, "0");
    const day = String(now.getDate()).padStart(2, "0");

    return `${year}-${month}-${day}`;
}

// ==========================================
// LOAD A PUZZLE
// ==========================================

async function loadPuzzle(puzzle) {
    const targetId = String(puzzle.filmId ?? "").trim();

    if (!targetId) {
        showMessage("This puzzle has no filmId.");
        return;
    }

    const selectedAnswer = films.find(
        film => String(film.id).trim() === targetId
    );

    if (!selectedAnswer) {
        showMessage(`Mystery film not found in films.json. ID: ${targetId}`);
        console.error("Missing mystery film:", targetId);
        return;
    }

    currentPuzzle = puzzle;
    answer = selectedAnswer;

    guesses = [];
    gameOver = false;

    // RESET RESULT CARD
    winSection.classList.add("hidden");

    // RESET SEARCH
    searchInput.value = "";
    searchInput.disabled = false;

    suggestionsBox.innerHTML = "";
    suggestionsBox.classList.remove("active");

    // RESET GRID
    initializeGrid();

    // UPDATE DATE
    document.getElementById("puzzle-date").textContent =
        `PUZZLE #${puzzle.puzzle_number ?? ""} · ${puzzle.date}`;

    showMessage("Type a film title and select your guess.");

    archivePanel.classList.add("hidden");

    console.log("Loaded puzzle:", puzzle);
    console.log("Mystery film:", answer);
}

// ==========================================
// ARCHIVE
// ==========================================

function buildArchive() {
    archiveList.innerHTML = "";

    const today = getLocalDate();

    // ONLY SHOW PUZZLES BEFORE TODAY
    const previousPuzzles = puzzles
        .filter(puzzle => puzzle.date && puzzle.date < today)
        .sort((a, b) => b.date.localeCompare(a.date));

    if (!previousPuzzles.length) {
        const empty = document.createElement("div");
        empty.className = "archive-empty";
        empty.textContent = "No previous puzzles available yet.";

        archiveList.appendChild(empty);
        return;
    }

    previousPuzzles.forEach(puzzle => {
        const button = document.createElement("button");

        button.type = "button";
        button.className = "archive-item";

        const date = document.createElement("span");
        date.className = "archive-item-date";
        date.textContent = formatDate(puzzle.date);

        const number = document.createElement("span");
        number.className = "archive-item-number";
        number.textContent = `PUZZLE #${puzzle.puzzle_number ?? "—"}`;

        button.appendChild(date);
        button.appendChild(number);

        button.addEventListener("click", () => {
            loadPuzzle(puzzle);
        });

        archiveList.appendChild(button);
    });
}

// ==========================================
// FORMAT ARCHIVE DATE
// ==========================================

function formatDate(dateString) {
    const date = new Date(`${dateString}T00:00:00`);

    return date.toLocaleDateString("en-PH", {
        year: "numeric",
        month: "long",
        day: "numeric"
    });
}

// ==========================================
// ARCHIVE BUTTON EVENTS
// ==========================================

archiveToggle.addEventListener("click", () => {
    archivePanel.classList.toggle("hidden");
});

archiveClose.addEventListener("click", () => {
    archivePanel.classList.add("hidden");
});

document.addEventListener("click", event => {
    if (!event.target.closest(".archive-wrapper")) {
        archivePanel.classList.add("hidden");
    }
});

// ==========================================
// INITIALIZE GRID
// ==========================================

function initializeGrid() {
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

    guessCount.textContent = "0";
}

// ==========================================
// FILM DATA HELPERS
// ==========================================

function getTitle(film) {
    return (
        film.philippineTitle ||
        film.title ||
        film.originalTitle ||
        "Untitled Film"
    );
}

function getYear(film) {
    const value =
        film.year ??
        (film.releaseDate
            ? String(film.releaseDate).substring(0, 4)
            : null);

    const year = Number(value);

    return Number.isFinite(year) && year > 0 ? year : null;
}

function getRuntime(film) {
    const value = film.runtimeMinutes ?? film.runtime;
    const runtime = Number(value);

    return Number.isFinite(runtime) && runtime > 0 ? runtime : null;
}

// SUPPORT ARRAYS OF STRINGS AND OBJECTS
function getNames(items) {
    if (!Array.isArray(items)) return [];

    return [
        ...new Set(
            items
                .map(item => {
                    if (typeof item === "string") {
                        return item.trim();
                    }

                    if (item && typeof item === "object") {
                        return String(item.name || "").trim();
                    }

                    return "";
                })
                .filter(Boolean)
        )
    ];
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

// ==========================================
// FIND COMMON VALUES
// ==========================================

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

// ==========================================
// YEAR COMPARISON
// ==========================================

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
// DIRECTION INDICATORS
// ==========================================

function getDirection(guessValue, answerValue) {
    if (guessValue === answerValue) {
        return "EXACT MATCH";
    }

    return answerValue > guessValue ? "↑" : "↓";
}

// ==========================================
// CATEGORY COMPARISON
// ==========================================

function compareCategory(guessValues, answerValues) {
    const common = findCommon(guessValues, answerValues);

    return {
        status: common.length > 0 ? "correct" : "no-match",
        value: guessValues.length ? guessValues.join(", ") : "N/A",
        subtitle: common.length > 0
            ? "COMMON VALUE"
            : "NO COMMON VALUE"
    };
}

// ==========================================
// CAST COMPARISON
// ==========================================

function compareCast(guessValues, answerValues) {
    const common = findCommon(guessValues, answerValues);

    if (common.length > 0) {
        return {
            status: "correct",
            value: "EVERYONE",
            subtitle: "COMMON VALUE"
        };
    }

    return {
        status: "no-match",
        value: "NONE",
        subtitle: "NO COMMON VALUE"
    };
}

// ==========================================
// COMPARE FILMS
// ==========================================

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

        actor: compareCast(
            getActors(guess),
            getActors(target)
        ),

        production: compareCategory(
            getProductionCompanies(guess),
            getProductionCompanies(target)
        )
    };
}

// ==========================================
// ADD GUESS TO GRID
// ==========================================

function addGuess(film) {
    const comparison = compareFilms(film, answer);
    const row = resultsBody.children[guesses.length];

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

    guesses.push(film.id);
    guessCount.textContent = guesses.length;
}

// ==========================================
// SEARCH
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

// ==========================================
// KEYBOARD SUPPORT
// ==========================================

searchInput.addEventListener("keydown", event => {
    if (event.key === "Enter") {
        event.preventDefault();

        const firstSuggestion =
            suggestionsBox.querySelector(".suggestion-item");

        if (
            firstSuggestion &&
            suggestionsBox.classList.contains("active") &&
            !gameOver
        ) {
            firstSuggestion.click();
        }
    }

    if (event.key === "Escape") {
        suggestionsBox.classList.remove("active");
    }
});

// ==========================================
// CLOSE SUGGESTIONS
// ==========================================

document.addEventListener("click", event => {
    if (!event.target.closest(".search-wrapper")) {
        suggestionsBox.classList.remove("active");
    }
});

// ==========================================
// SUBMIT GUESS
// ==========================================

function submitGuess(film) {
    if (gameOver || !film || !answer) return;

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

    document.getElementById("result-heading").textContent =
        won ? "YOU GOT IT!" : "GAME OVER!";

    // MOVE RESULT CARD TO THE TOP
    const gameContainer = document.querySelector(".game-container");

    gameContainer.insertBefore(
        winSection,
        gameContainer.firstElementChild
    );

    winSection.classList.remove("hidden");

    document.getElementById("share-result").onclick = shareResult;

    winSection.scrollIntoView({
        behavior: "smooth",
        block: "start"
    });
}

// ==========================================
// SHARE RESULTS
// ==========================================

function shareResult() {
    const won = guesses.length > 0 &&
        String(guesses[guesses.length - 1]) === String(answer.id);

    const squares = {
        correct: "🟩",
        close: "🟨",
        near: "🟧",
        "no-match": "⬜"
    };

    let shareGrid = "";

    guesses.forEach((guessId, index) => {
        const row = resultsBody.children[index];

        if (!row) return;

        const cells = Array.from(row.children).slice(1);

        const line = cells.map(cell => {
            const status = [
                "correct",
                "close",
                "near",
                "no-match"
            ].find(className =>
                cell.classList.contains(className)
            );

            return squares[status] || "⬜";
        }).join("");

        shareGrid += line + "\n";
    });

    const resultText = [
        `WORDelikula #${currentPuzzle?.puzzle_number ?? ""}`,
        `${won ? guesses.length : "X"}/${MAX_GUESSES}`,
        "",
        shareGrid.trimEnd(),
        "",
        "A Pelikula Game"
    ].join("\n");

    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(resultText)
            .then(() => {
                showMessage("Results copied! Share your score.");
            })
            .catch(error => {
                console.error("Clipboard error:", error);
                fallbackCopy(resultText);
            });
    } else {
        fallbackCopy(resultText);
    }
}

// ==========================================
// CLIPBOARD FALLBACK
// ==========================================

function fallbackCopy(text) {
    const textarea = document.createElement("textarea");

    textarea.value = text;
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";

    document.body.appendChild(textarea);
    textarea.select();

    try {
        document.execCommand("copy");
        showMessage("Results copied! Share your score.");
    } catch (error) {
        console.error("Copy failed:", error);
        showMessage("Unable to copy results.");
    }

    textarea.remove();
}

// ==========================================
// MESSAGES
// ==========================================

function showMessage(text) {
    if (message) {
        message.textContent = text;
    }
}

// ==========================================
// START
// ==========================================

initializeGame();
