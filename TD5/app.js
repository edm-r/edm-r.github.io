import { createGestureTracker } from "./gestures.js";
import { openHandInput } from "./vision.js";

const byId = (id) => document.getElementById(id);
const canvas = byId("sandbox");
const cameraButton = byId("camera-toggle");
const cameraStatus = byId("camera-status");
const previewButton = byId("preview-toggle");
const resetButton = byId("reset");
const trackingLabel = byId("tracking-label");
const gestureRows = document.querySelectorAll("[data-gesture]");
const tracker = createGestureTracker();

const CAMERA_STATES = {
    off: ["Activer la caméra", "Caméra inactive"],
    loading: ["Annuler", "Connexion…"],
    on: ["Couper la caméra", "Caméra active"],
    error: ["Réessayer la caméra", "Caméra indisponible"]
};
const GESTURE_LABELS = {
    idle: "En attente",
    tracking: "Une main",
    grab: "Pincement",
    scale: "Deux mains",
    rotate: "Rotation",
    shockwave: "Onde de choc"
};
const DEFAULT_CAMERA_MESSAGE = "Les images de la webcam sont traitées dans ton navigateur.";

let sandbox;
let input;
let cameraRequest;
let selected = null;
let grabbed = null;
let drag = null;
let activeMode = "";
let shockUntil = 0;

function setCameraState(state, message) {
    const [buttonText, statusText] = CAMERA_STATES[state];
    cameraButton.dataset.state = state;
    byId("camera-label").textContent = buttonText;
    byId("connection").dataset.state = state;
    byId("connection-label").textContent = statusText;
    cameraStatus.textContent = message;
    cameraStatus.dataset.error = String(state === "error");
    previewButton.disabled = state !== "on";
}

function showPreview(visible) {
    byId("preview").dataset.visible = String(visible);
    previewButton.setAttribute("aria-pressed", String(visible));
}

function select(target) {
    selected = target;
    sandbox.setSelection(target);
    byId("object-label").textContent = target ? sandbox.getTargetLabel(target) : "Aucun";
}

function releaseGrab() {
    if (grabbed) sandbox.endGrab(grabbed);
    grabbed = null;
}

function showMode(mode) {
    if (mode === activeMode) return;
    activeMode = mode;
    trackingLabel.textContent = GESTURE_LABELS[mode] ?? "Hors ligne";
    for (const row of gestureRows) row.dataset.active = String(row.dataset.gesture === mode);
}

function stopCamera(state = "off", message = DEFAULT_CAMERA_MESSAGE) {
    const pending = cameraRequest;
    cameraRequest = null;
    pending?.abort();
    input?.close();
    input = null;
    tracker.reset();
    if (!drag) releaseGrab();
    sandbox.setHands([]);
    shockUntil = 0;
    showMode("");
    showPreview(false);
    setCameraState(state, message);
}

async function toggleCamera() {
    if (input || cameraRequest) {
        stopCamera();
        return;
    }

    const request = new AbortController();
    cameraRequest = request;
    setCameraState("loading", "Activation de la caméra…");
    try {
        const session = await openHandInput(byId("webcam"), {
            signal: request.signal,
            onProgress(message) {
                if (cameraRequest === request) cameraStatus.textContent = message;
            }
        });
        if (cameraRequest !== request) {
            session.close();
            return;
        }
        cameraRequest = null;
        input = session;
        setCameraState("on", "Place une main dans le champ de la webcam.");
        showMode("idle");
    } catch (error) {
        if (cameraRequest === request) stopCamera("error", error.message);
    }
}

function handleHands(hands, timestamp) {
    sandbox.setHands(hands);
    if (drag) return;
    const gesture = tracker.update(hands, timestamp);

    if (gesture.pinchEnded) releaseGrab();
    if (gesture.pinchStarted) {
        const target = sandbox.pick(gesture.primary);
        select(target);
        if (target) {
            grabbed = target;
            sandbox.beginGrab(target, gesture.primary);
        }
    }
    if (gesture.pinching && grabbed) sandbox.moveGrab(grabbed, gesture.primary);

    if (gesture.scaleFactor !== 1) {
        if (selected) sandbox.scale(selected, gesture.scaleFactor);
        else sandbox.zoom(gesture.scaleFactor);
    }
    if (gesture.mode === "rotate") sandbox.rotate(selected, gesture.rotation);
    if (gesture.shockwave) {
        sandbox.shockwave(gesture.shockwave);
        shockUntil = timestamp + 550;
    }
    const showShock = timestamp < shockUntil && (gesture.mode === "tracking" || gesture.mode === "idle");
    showMode(showShock ? "shockwave" : gesture.mode);
}

function frame(timestamp) {
    if (input) {
        try {
            const hands = input.read(timestamp);
            if (hands !== null) handleHands(hands, timestamp);
        } catch (error) {
            stopCamera("error", error.message);
        }
    }
    sandbox.render(timestamp);
    requestAnimationFrame(frame);
}

function pointerPoint(event) {
    const bounds = canvas.getBoundingClientRect();
    return {
        x: Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width)),
        y: Math.max(0, Math.min(1, (event.clientY - bounds.top) / bounds.height)),
        z: 0
    };
}

function pointerDown(event) {
    if (!event.isPrimary || event.button !== 0 || drag || grabbed) return;
    const point = pointerPoint(event);
    select(sandbox.pick(point));
    drag = { id: event.pointerId, point };
    if (selected) {
        grabbed = selected;
        sandbox.beginGrab(selected, point);
    }
    canvas.setPointerCapture(event.pointerId);
}

function pointerMove(event) {
    if (drag?.id !== event.pointerId) return;
    const point = pointerPoint(event);
    if (grabbed) sandbox.moveGrab(grabbed, point);
    else sandbox.rotate(null, { x: (point.y - drag.point.y) * 2.7, y: (point.x - drag.point.x) * 3.8, z: 0 });
    drag.point = point;
}

function pointerUp(event) {
    if (drag?.id !== event.pointerId) return;
    releaseGrab();
    drag = null;
    tracker.reset();
}

function keyboardControls(event) {
    const rotations = {
        ArrowLeft: { x: 0, y: -.12, z: 0 },
        ArrowRight: { x: 0, y: .12, z: 0 },
        ArrowUp: { x: -.12, y: 0, z: 0 },
        ArrowDown: { x: .12, y: 0, z: 0 }
    };
    if (Object.hasOwn(rotations, event.key)) {
        sandbox.rotate(selected, rotations[event.key]);
    } else if (event.key === "Enter") {
        if (event.repeat) return;
        releaseGrab();
        select(sandbox.pickNext(selected));
    } else if (["+", "=", "-", "−"].includes(event.key)) {
        const factor = event.key === "+" || event.key === "=" ? 1.1 : 1 / 1.1;
        if (selected) sandbox.scale(selected, factor);
        else sandbox.zoom(factor);
    } else if (event.key === " ") {
        if (event.repeat) return;
        sandbox.shockwave({ x: .5, y: .5, z: 0 });
    } else if (event.key === "Escape") {
        releaseGrab();
        select(null);
    } else {
        return;
    }
    event.preventDefault();
}

try {
    const { createSandbox } = await import("./scene.js");
    sandbox = createSandbox(canvas);
    cameraButton.disabled = false;
    resetButton.disabled = false;
    cameraButton.addEventListener("click", toggleCamera);
    previewButton.addEventListener("click", () => showPreview(previewButton.getAttribute("aria-pressed") !== "true"));
    resetButton.addEventListener("click", () => {
        releaseGrab();
        tracker.reset();
        drag = null;
        shockUntil = 0;
        sandbox.reset();
        select(null);
        showMode(input ? "idle" : "");
    });
    canvas.addEventListener("pointerdown", pointerDown);
    canvas.addEventListener("pointermove", pointerMove);
    canvas.addEventListener("pointerup", pointerUp);
    canvas.addEventListener("pointercancel", pointerUp);
    canvas.addEventListener("lostpointercapture", pointerUp);
    canvas.addEventListener("keydown", keyboardControls);
    window.addEventListener("pagehide", () => stopCamera());
    requestAnimationFrame(frame);
} catch (error) {
    byId("scene-error").textContent = "La scène 3D n’a pas pu démarrer. Vérifie ta connexion et que ton navigateur prend en charge WebGL 2.";
    byId("scene-error").hidden = false;
    console.warn("Initialisation de la scène TD5 :", error);
}
