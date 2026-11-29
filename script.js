
const FILMS_URL = "data/films.json";
const PUZZLES_URL = "data/puzzles.json";
const MAX_GUESSES = 8;

// ==========================================
// GAME DATA
// ==========================================

let films = [];
let puzzles = [];
let answer = null;
let guesses = [];
let gameOver = false;

// ==========================================
// ELEMENTS
// ==========================================

const searchInput = document.getElementById("film-search");
const suggestionsBox = document.getElementById("suggestions");
const resultsBody = document.getElementById("results-body");
const guessCount = document.getElementById("guess-count");
const message = document.getElementById("message");

// ==========================================
// INITIALIZE GAME
// ==========================================

async function initializeGame() {
    try {
        showMessage("Loading puzzle...");

        const [filmsResponse, puzzlesResponse] = await Promise.all([
            fetch(FILMS_URL),
            fetch(PUZZLES_URL)
        ]);

        if (!filmsResponse.ok) {
            throw new Error(
                `Cannot load films.json: ${filmsResponse.status}`
            );
        }

        if (!puzzlesResponse.ok) {
            throw new Error(
                `Cannot load puzzles.json: ${puzzlesResponse.status}`
            );
        }

        const filmsData = await filmsResponse.json();
        const puzzlesData = await puzzlesResponse.json();

        // LOAD FILMS
        if (Array.isArray(filmsData)) {
            films = filmsData;
        } else if (Array.isArray(filmsData.films)) {
            films = filmsData.films;
        } else if (Array.isArray(filmsData.results)) {
            films = filmsData.results;
        } else {
            films = [filmsData];
        }

        // LOAD PUZZLES
        if (Array.isArray(puzzlesData)) {
            puzzles = puzzlesData;
        } else if (Array.isArray(puzzlesData.puzzles)) {
            puzzles = puzzlesData.puzzles;
        } else {
            puzzles = [];
        }

        // REMOVE INVALID FILMS
        films = films.filter(film =>
            film &&
            film.id !== undefined &&
            film.id !== null
        );

        console.log("Films loaded:", films.length);
        console.log("Puzzles loaded:", puzzles.length);

        if (!films.length) {
            throw new Error("No films found in films.json.");
        }

        const today = getLocalDate();

        console.log("Today's date:", today);

        // FIND TODAY'S PUZZLE
        const dailyPuzzle = puzzles.find(
            puzzle => puzzle.date === today
        );

        console.log("Daily puzzle:", dailyPuzzle);

        if (!dailyPuzzle) {
            const puzzleDate = document.getElementById("puzzle-date");

            if (puzzleDate) {
                puzzleDate.textContent = "NO PUZZLE AVAILABLE";
            }

            showMessage("No puzzle available for today yet.");
            searchInput.disabled = true;
            return;
        }

        if (dailyPuzzle.filmId == null) {
            throw new Error("Today's puzzle has no filmId.");
        }

        // FIND MYSTERY FILM
        const targetId = String(dailyPuzzle.filmId).trim();

        answer = films.find(
            film => String(film.id).trim() === targetId
        );

        console.log("Mystery film ID:", targetId);
        console.log("Mystery film:", answer);

        if (!answer) {
            throw new Error(
                `Mystery film not found. ID: ${targetId}`
            );
        }

        // INITIALIZE GRID
        initializeGrid();

        const puzzleDate = document.getElementById("puzzle-date");

        if (puzzleDate) {
            puzzleDate.textContent =
                `PUZZLE #${dailyPuzzle.puzzle_number ?? ""} · ${today}`;
        }

        searchInput.disabled = false;
        showMessage("");

    } catch (error) {
        console.error("GAME INITIALIZATION ERROR:", error);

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
// INITIALIZE 8 x 8 GRID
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

    return Number.isFinite(year) && year > 0
        ? year
        : null;
}

function getRuntime(film) {
    const value = film.runtimeMinutes ?? film.runtime;
    const runtime = Number(value);

    return Number.isFinite(runtime) && runtime > 0
        ? runtime
        : null;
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

    if (answerValue > guessValue) {
        return "↑";
    }

    return "↓";
}

// ==========================================
// CATEGORY COMPARISON
// ==========================================

// ALWAYS SHOW THE GUESSED FILM'S ACTUAL VALUES.
// COLOR DEPENDS ON WHETHER THERE IS A COMMON VALUE.

function compareCategory(guessValues, answerValues) {
    const common = findCommon(guessValues, answerValues);

    return {
        status: common.length ? "correct" : "no-match",

        value: guessValues.length
            ? guessValues.join(", ")
            : "N/A",

        subtitle: common.length
            ? "COMMON VALUE"
            : "NO COMMON VALUE"
    };
}

// ==========================================
// CAST COMPARISON
// ==========================================

// IF THERE IS AT LEAST ONE SHARED ACTOR,
// DISPLAY EVERYONE.
// IF THERE IS NO SHARED ACTOR,
// DISPLAY THE ACTUAL CAST OF THE GUESSED FILM.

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
        value: guessValues.length
            ? guessValues.join(", ")
            : "N/A",
        subtitle: "NO COMMON VALUE"
    };
}

// ==========================================
// COMPARE TWO FILMS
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
// FILL NEXT AVAILABLE ROW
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
// AUTOCOMPLETE SEARCH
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

            return (
                startsA - startsB ||
                titleA.localeCompare(titleB)
            );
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
            !gameOver &&
            suggestionsBox.classList.contains("active")
        ) {
            firstSuggestion.click();
        }
    }

    if (event.key === "Escape") {
        suggestionsBox.classList.remove("active");
    }
});

// ==========================================
// CLOSE SUGGESTIONS WHEN CLICKING OUTSIDE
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

    // RESET SEARCH
    searchInput.value = "";
    suggestionsBox.innerHTML = "";
    suggestionsBox.classList.remove("active");

    showMessage("");

    // CHECK IF CORRECT
    if (String(film.id) === String(answer.id)) {
        finishGame(true);
        return;
    }

    // CHECK MAXIMUM GUESSES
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

    const winSection = document.getElementById("win-section");

    if (!winSection) {
        console.warn("win-section element not found.");
        return;
    }

    const heading = winSection.querySelector("h2");
    const icon = winSection.querySelector(".win-icon");
    const description = winSection.querySelector("p");

    if (won) {
        if (heading) heading.textContent = "YOU GOT IT!";
        if (icon) icon.textContent = "✦";
        if (description) {
            description.textContent = "The mystery film was:";
        }
    } else {
        if (heading) heading.textContent = "GAME OVER!";
        if (icon) icon.textContent = "✦";
        if (description) {
            description.textContent =
                "Better luck next time! The mystery film was:";
        }
    }

    const answerTitle = document.getElementById("answer-title");

    if (answerTitle) {
        answerTitle.textContent = getTitle(answer);
    }

    const winDescription =
        document.getElementById("win-description");

    if (winDescription) {
        winDescription.textContent = won
            ? `You identified the mystery film in ${guesses.length} ${
                guesses.length === 1 ? "guess" : "guesses"
            }!`
            : `You used all ${MAX_GUESSES} guesses.`;
    }

    winSection.classList.remove("hidden");

    winSection.scrollIntoView({
        behavior: "smooth",
        block: "center"
    });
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
// START GAME
// ==========================================

initializeGame();
