import * as ort from "./assets/runtime/ort.wasm.min.mjs";

// GitHub Pages can serve this model on a normal page without isolation headers.
// Run the model in this worker so image encoding leaves the page responsive.
ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmPaths = new URL("./assets/runtime/", import.meta.url).href;

const modelDirectory = new URL("./assets/model/", import.meta.url);
const maxPixels = 36_000_000;
const sessionOptions = { executionProviders: ["wasm"] };
const heads = new Map();
let models;

function progress(label, message) {
    self.postMessage({ type: "progress", label, message });
}

async function fetchAsset(name) {
    const response = await fetch(new URL(name, modelDirectory));
    if (!response.ok) {
        throw new Error(`Could not load ${name}. Check the GitHub Pages upload and your connection.`);
    }
    return response;
}

async function loadModels() {
    progress("Downloading model", "The first run loads the browser model. Keep this page open.");
    const config = await (await fetchAsset("model.json")).json();
    let completed = 0;
    const [externalData, graph] = await Promise.all([
        Promise.all(config.weightFiles.map(async path => {
            const data = new Uint8Array(await (await fetchAsset(path)).arrayBuffer());
            completed += 1;
            progress("Downloading model", `Loaded ${completed} of ${config.weightFiles.length} model parts…`);
            return { path, data };
        })),
        fetchAsset(config.graph).then(response => response.arrayBuffer()),
    ]);

    progress("Preparing model", "Starting the model in your browser…");
    const encoder = await ort.InferenceSession.create(new Uint8Array(graph), {
        ...sessionOptions, externalData,
    });
    const canvas = new OffscreenCanvas(config.size, config.size);
    const context = canvas.getContext("2d", { alpha: false, willReadFrequently: true });
    if (!context) throw new Error("This browser could not prepare the images. Try a current browser.");
    context.imageSmoothingQuality = "high";
    return { config, encoder, canvas, context };
}

async function prepareImage(file, { config, canvas, context }) {
    let bitmap;
    try {
        bitmap = await createImageBitmap(file, { imageOrientation: "from-image", colorSpaceConversion: "none" });
    } catch {
        throw new Error(`${file.name} could not be opened. Choose a valid JPG or PNG.`);
    }
    const { size, mean, std } = config;
    try {
        if (bitmap.width * bitmap.height > maxPixels) {
            throw new Error(`${file.name} is over 36 megapixels. Choose a smaller photo.`);
        }
        context.fillStyle = "#fff";
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(bitmap, 0, 0, size, size);
    } finally {
        bitmap.close();
    }
    const rgba = context.getImageData(0, 0, size, size).data;
    const plane = size * size;
    const values = new Float32Array(3 * plane);
    for (let c = 0; c < 3; c += 1) {
        const offset = c * plane;
        for (let i = 0; i < plane; i += 1) {
            values[offset + i] = (rgba[4 * i + c] / 255 - mean[c]) / std[c];
        }
    }
    return new ort.Tensor("float32", values, [1, 3, size, size]);
}

async function headSession(model, config) {
    if (!heads.has(model)) {
        const head = await (await fetchAsset(config.heads[model])).arrayBuffer();
        heads.set(model, await ort.InferenceSession.create(new Uint8Array(head), sessionOptions));
    }
    return heads.get(model);
}

async function predict(files) {
    if (!Array.isArray(files) || files.length < 1 || files.length > 10) {
        throw new Error("Choose one whole-leaf photo and up to nine microscope photos.");
    }
    models ??= await loadModels();
    const { config, encoder } = models;
    const features = new Float32Array(files.length * config.featureCount);
    for (const [i, file] of files.entries()) {
        progress("Classifying", `Processing photo ${i + 1} of ${files.length}…`);
        const image = await prepareImage(file, models);
        try {
            const { cls } = await encoder.run({ image });
            features.set(cls.data, i * config.featureCount);
            cls.dispose();
        } finally {
            image.dispose();
        }
    }

    const count = files.length - 1;
    const model = count ? "E4" : "E1";
    const head = await headSession(model, config);
    const input = new ort.Tensor("float32", features, [1, files.length, config.featureCount]);
    let probability;
    try {
        const { p_unhealthy } = await head.run({ features: input });
        probability = p_unhealthy.data[0];
        p_unhealthy.dispose();
    } finally {
        input.dispose();
    }
    if (!Number.isFinite(probability) || probability < 0 || probability > 1) {
        throw new Error("The model did not return a usable score. Try again with another photo.");
    }
    const unhealthy = probability >= config.threshold;
    return {
        classification: unhealthy ? "Visually unhealthy" : "Visually healthy",
        confidence: unhealthy ? probability : 1 - probability,
        microscope_count: count,
        model,
        experimental: count > 0 && count < 9,
    };
}

self.addEventListener("message", async ({ data }) => {
    try {
        const result = await predict(data.files);
        self.postMessage({ type: "result", result });
    } catch (error) {
        const message = error instanceof TypeError
            ? "The browser could not load the model. Check your connection and retry."
            : error.message || "Classification failed. Reload this page and try again.";
        self.postMessage({ type: "error", message });
    }
});
