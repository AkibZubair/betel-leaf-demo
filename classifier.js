"use strict";

const element = id => document.getElementById(id);
const maxMicroscopePhotos = 9;
const maxImageBytes = 5 * 1024 * 1024;
const canRun = location.protocol !== "file:"
    && "Worker" in window && "WebAssembly" in window && "OffscreenCanvas" in window;
const state = {
    macro: null,
    microscope: [],
    busy: false,
    worker: null,
    previewUrls: [],
};

const controls = [
    "macro-input", "micro-input", "remove-macro", "clear-micro",
    "example-healthy", "example-unhealthy",
];

function showError(message = "") {
    element("form-error").textContent = message;
    element("form-error").hidden = !message;
}

function showPlaceholder(message = "Add a whole-leaf photo or load a study example to get started.") {
    element("empty-result").textContent = message;
    element("empty-result").hidden = false;
    element("score-result").hidden = true;
}

function setModelStatus(label, kind) {
    const status = element("model-state");
    status.textContent = label;
    status.dataset.state = kind;
}

function modeText(count) {
    if (count === 0) return "Macro-only mode · E1";
    if (count === maxMicroscopePhotos) return "Full macro–micro mode · E4";
    return "Experimental partial-view mode · E4";
}

function updateControls(busyLabel = "Classifying…") {
    for (const id of controls) element(id).disabled = state.busy;
    for (const button of document.querySelectorAll(".remove-image")) button.disabled = state.busy;
    element("classify").disabled = state.busy || !state.macro || !canRun;
    element("classify").textContent = state.busy ? busyLabel : "Classify leaf";
}

function imageUrl(file) {
    const url = URL.createObjectURL(file);
    state.previewUrls.push(url);
    return url;
}

function renderSelection() {
    for (const url of state.previewUrls) URL.revokeObjectURL(url);
    state.previewUrls = [];

    const hasMacro = Boolean(state.macro);
    element("macro-dropzone").hidden = hasMacro;
    element("macro-preview").hidden = !hasMacro;
    if (hasMacro) {
        element("macro-thumbnail").src = imageUrl(state.macro);
        element("macro-name").textContent = state.macro.name;
    } else {
        element("macro-thumbnail").removeAttribute("src");
    }

    const previews = element("micro-previews");
    previews.replaceChildren();
    state.microscope.forEach((file, index) => {
        const item = document.createElement("li");
        const img = document.createElement("img");
        img.src = imageUrl(file);
        img.alt = `Microscope photo ${index + 1}`;

        const label = document.createElement("div");
        label.className = "thumb-label";
        label.textContent = `View ${index + 1}`;

        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "remove-image";
        remove.textContent = "×";
        remove.setAttribute("aria-label", `Remove microscope photo ${index + 1}`);
        remove.addEventListener("click", () => {
            state.microscope.splice(index, 1);
            selectionChanged();
            element("micro-input").focus();
        });
        item.append(img, remove, label);
        previews.append(item);
    });

    const count = state.microscope.length;
    element("micro-count").textContent = `${count} / ${maxMicroscopePhotos}`;
    element("clear-micro").hidden = count === 0;
    element("mode-message").textContent = modeText(count);
    updateControls();
}

function selectionChanged() {
    showError();
    showPlaceholder(state.macro ? "Choose Classify leaf to run the model." : undefined);
    renderSelection();
}

function validateFiles(files) {
    for (const file of files) {
        if (!/\.(jpe?g|png)$/i.test(file.name)) {
            throw new Error(`${file.name} must be a JPG or PNG image.`);
        }
        if (!file.size || file.size > maxImageBytes) {
            throw new Error(`${file.name} must be between 1 byte and 5 MB.`);
        }
    }
}

function selectMacro(files) {
    if (!files.length) return;
    if (files.length !== 1) throw new Error("Choose one whole-leaf photo.");
    validateFiles(files);
    state.macro = files[0];
    selectionChanged();
    element("remove-macro").focus();
}

function appendMicroscope(files) {
    if (!files.length) return;
    validateFiles(files);
    if (state.microscope.length + files.length > maxMicroscopePhotos) {
        throw new Error("Choose up to nine microscope photos in total.");
    }
    state.microscope.push(...files);
    selectionChanged();
}

function bindUploader(inputId, zoneId, onFiles) {
    const input = element(inputId);
    const zone = element(zoneId);
    const process = files => {
        if (state.busy) return;
        try {
            onFiles(Array.from(files));
        } catch (error) {
            showError(error.message);
        }
    };
    input.addEventListener("change", () => {
        process(input.files);
        input.value = "";
    });
    zone.addEventListener("dragover", event => {
        event.preventDefault();
        if (!state.busy) zone.classList.add("dragging");
    });
    zone.addEventListener("dragleave", () => zone.classList.remove("dragging"));
    zone.addEventListener("drop", event => {
        event.preventDefault();
        zone.classList.remove("dragging");
        process(event.dataTransfer.files);
    });
}

function predictInBrowser(files) {
    const worker = state.worker ??= new Worker("./prediction-worker.js", { type: "module" });
    return new Promise((resolve, reject) => {
        worker.onmessage = ({ data }) => {
            if (data.type === "progress") {
                setModelStatus(data.label, "checking");
                showPlaceholder(data.message);
            } else if (data.type === "result") {
                resolve(data.result);
            } else if (data.type === "error") {
                reject(new Error(data.message));
            }
        };
        worker.onerror = () => {
            worker.terminate();
            state.worker = null;
            reject(new Error("The model could not start. Check that the complete assets folder was uploaded, then try again in a current browser."));
        };
        worker.postMessage({ files });
    });
}

function showPrediction(result) {
    const percent = result.confidence * 100;
    const score = element("score-result");
    score.dataset.class = result.classification === "Visually unhealthy" ? "unhealthy" : "healthy";
    element("predicted-class").textContent = result.classification;
    element("confidence-text").textContent = percent > 99.9 ? ">99.9%" : `${percent.toFixed(1)}%`;
    element("confidence-progress").value = percent;
    const count = result.microscope_count;
    const views = count === 1 ? "microscope photo" : "microscope photos";
    element("model-use").textContent = `${result.model} · 1 whole-leaf photo · ${count} ${views}`;
    element("partial-notice").hidden = !result.experimental;
    element("empty-result").hidden = true;
    score.hidden = false;
}

async function runPrediction(event) {
    event.preventDefault();
    if (state.busy || !state.macro || !canRun) return;

    state.busy = true;
    showError();
    showPlaceholder("Starting the browser model…");
    updateControls();

    try {
        const result = await predictInBrowser([state.macro, ...state.microscope]);
        setModelStatus("Model ready", "ready");
        showPrediction(result);
    } catch (error) {
        setModelStatus("Try again", "missing");
        showError(error.message);
        showPlaceholder("Check the message beside the selected photos and try again.");
    } finally {
        state.busy = false;
        updateControls();
    }
}

async function loadExample(kind) {
    if (state.busy) return;
    state.busy = true;
    showError();
    updateControls("Loading example…");
    const names = [
        "macro.png",
        ...Array.from({ length: maxMicroscopePhotos }, (_, index) =>
            `m${String(index + 1).padStart(2, "0")}.jpg`),
    ];
    try {
        const files = await Promise.all(names.map(async name => {
            const response = await fetch(`assets/samples/${kind}/${name}`);
            if (!response.ok) throw new Error("The study example could not be loaded.");
            const image = await response.blob();
            return new File([image], `${kind}-${name}`, { type: image.type });
        }));
        [state.macro, ...state.microscope] = files;
        selectionChanged();
    } catch (error) {
        showError(error.message);
    } finally {
        state.busy = false;
        updateControls();
    }
}

bindUploader("macro-input", "macro-dropzone", selectMacro);
bindUploader("micro-input", "micro-dropzone", appendMicroscope);
element("remove-macro").addEventListener("click", () => {
    state.macro = null;
    selectionChanged();
    element("macro-input").focus();
});
element("clear-micro").addEventListener("click", () => {
    state.microscope = [];
    selectionChanged();
    element("micro-input").focus();
});
element("classifier-form").addEventListener("submit", runPrediction);
element("example-healthy").addEventListener("click", () => loadExample("healthy"));
element("example-unhealthy").addEventListener("click", () => loadExample("unhealthy"));
if (!canRun) {
    setModelStatus("Browser setup", "missing");
    const message = element("setup-message");
    message.textContent = location.protocol === "file:"
        ? "Open the website from its GitHub Pages link to use the classifier."
        : "Use a current browser such as Chrome or Edge to run the classifier.";
    message.hidden = false;
}
